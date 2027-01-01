import { randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';
import { ApiError, uuid } from '../security.ts';
import {
  initializeSandboxCheckout, verifySandboxCheckout,
  type CheckoutCustomer, type MerchantConfig
} from './checkout.mjs';

const STAGING_RETURN_URL = 'https://global-money-uae-staging-204.onrender.com/eps-sandbox/return';
const CUSTOMER_KEYS = [
  'customerName', 'customerEmail', 'customerAddress', 'customerCity',
  'customerState', 'customerPostcode', 'customerCountry', 'customerPhone'
] as const;

type SandboxSettings = {
  merchant: MerchantConfig;
  customer: CheckoutCustomer;
  ratePaisaPerAed: number;
  customerId: string;
};

type PreviewOrder = {
  id: string;
  merchant_reference: string;
  amount_aed_minor: number;
  amount_bdt_minor: number;
  state: 'initializing' | 'checkout_unavailable' | 'pending' | 'credited' | 'failed';
  checkout_url: string | null;
};

export function epsSandboxSettings(env: NodeJS.ProcessEnv = process.env): SandboxSettings | undefined {
  if (env.EPS_SANDBOX_TOP_UP_ENABLED !== 'true' ||
      env.RENDER_SERVICE_NAME !== 'global-money-uae-staging-204') return;

  const merchant = {
    userName: env.EPS_SANDBOX_USERNAME ?? '', password: env.EPS_SANDBOX_PASSWORD ?? '',
    hashKey: env.EPS_SANDBOX_HASH_KEY ?? '', merchantId: env.EPS_SANDBOX_MERCHANT_ID ?? '',
    storeId: env.EPS_SANDBOX_STORE_ID ?? ''
  };
  const ratePaisaPerAed = Number(env.EPS_SANDBOX_RATE_PAISA_PER_AED);
  const customerId = env.GM264_ADD_MONEY_TEST_CUSTOMER_ID;
  if (Object.values(merchant).some(value => !value.trim()) || !customerId ||
      !Number.isSafeInteger(ratePaisaPerAed) || ratePaisaPerAed <= 0) return;

  let customer: CheckoutCustomer;
  try {
    uuid(customerId);
    const candidate: unknown = JSON.parse(env.EPS_SANDBOX_CUSTOMER_JSON ?? '{}');
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) ||
        CUSTOMER_KEYS.some(key => typeof (candidate as Record<string, unknown>)[key] !== 'string' ||
          !(candidate as Record<string, string>)[key].trim())) return;
    customer = Object.fromEntries(CUSTOMER_KEYS.map(key => [key, (candidate as CheckoutCustomer)[key]])) as CheckoutCustomer;
  } catch {
    return;
  }
  return { merchant, customer, ratePaisaPerAed, customerId };
}

export function previewQuote(amountMinor: unknown, ratePaisaPerAed: number) {
  if (typeof amountMinor !== 'number' || !Number.isInteger(amountMinor) || amountMinor < 1 || amountMinor > 10_000_000) {
    throw new ApiError(400, 'Invalid preview AED amount');
  }
  const amountPaisa = (BigInt(amountMinor) * BigInt(ratePaisaPerAed) + 50n) / 100n;
  if (amountPaisa < 1n || amountPaisa > 2_147_483_647n) throw new ApiError(400, 'Invalid sandbox BDT amount');
  return { amountMinor, amountPaisa: Number(amountPaisa) };
}

function publicOrder(order: PreviewOrder) {
  return {
    id: order.id, status: order.state, amountAedMinor: order.amount_aed_minor,
    amountBdtMinor: order.amount_bdt_minor,
    checkoutUrl: order.state === 'pending' ? order.checkout_url : null, sandboxOnly: true
  };
}

async function releaseStaleInitialization(c: PoolClient, customerId: string) {
  await c.query(`UPDATE eps_sandbox_top_ups SET state='checkout_unavailable'
    WHERE customer_id=$1 AND state='initializing' AND created_at < now()-interval '1 minute'`, [customerId]);
}

export async function readOpenEpsSandboxTopUp(c: PoolClient, settings: SandboxSettings) {
  const order = (await c.query<PreviewOrder>(`SELECT * FROM eps_sandbox_top_ups
    WHERE customer_id=$1 AND (state='pending' OR (state='initializing' AND created_at>=now()-interval '1 minute'))`,
    [settings.customerId])).rows[0];
  return { order: order ? publicOrder(order) : null };
}

export async function createEpsSandboxTopUp(c: PoolClient, settings: SandboxSettings,
  body: Record<string, unknown>, fetchImpl?: typeof fetch) {
  const requestKey = uuid(body.requestKey);
  const { amountMinor, amountPaisa } = previewQuote(body.amountAedMinor, settings.ratePaisaPerAed);
  if (body.expectedAmountBdtMinor !== amountPaisa) throw new ApiError(409, 'Refresh the sandbox quote before continuing');
  await releaseStaleInitialization(c, settings.customerId);
  const merchantReference = String(randomInt(10_000_000_000_000, 100_000_000_000_000));
  const created = await c.query<PreviewOrder>(`INSERT INTO eps_sandbox_top_ups
    (customer_id,request_key,merchant_reference,amount_aed_minor,amount_bdt_minor)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING *`,
    [settings.customerId, requestKey, merchantReference, amountMinor, amountPaisa]);
  const order = created.rows[0];
  if (!order) {
    const prior = (await c.query<PreviewOrder>(`SELECT * FROM eps_sandbox_top_ups
      WHERE customer_id=$1 AND request_key=$2`, [settings.customerId, requestKey])).rows[0];
    if (!prior) throw new ApiError(409, 'Check the open sandbox top-up before starting another');
    if (prior.amount_aed_minor !== amountMinor) throw new ApiError(409, 'Top-up request amount changed');
    return publicOrder(prior);
  }

  // Keep the unique order even if the provider cannot confirm initialization.
  await c.query('COMMIT');
  let checkoutUrl: string | null = null;
  try {
    const response = await initializeSandboxCheckout(settings.merchant, {
      currency: 'BDT', amountPaisa, merchantTransactionId: order.merchant_reference,
      customerOrderId: order.id, customer: settings.customer, productName: 'GLOBAL MONEY UAE sandbox top-up',
      returnUrls: { success: STAGING_RETURN_URL, fail: STAGING_RETURN_URL, cancel: STAGING_RETURN_URL }
    }, fetchImpl);
    checkoutUrl = response.checkoutUrl;
  } catch {
    // A retry with the same request key never starts another provider payment.
  }
  await c.query('BEGIN');
  const updated = (await c.query<PreviewOrder>(`UPDATE eps_sandbox_top_ups
    SET state=$2, checkout_url=$3 WHERE id=$1 AND state='initializing' RETURNING *`,
    [order.id, checkoutUrl ? 'pending' : 'checkout_unavailable', checkoutUrl])).rows[0];
  if (!updated) throw new ApiError(409, 'Top-up status changed');
  return publicOrder(updated);
}

export async function verifyEpsSandboxTopUp(c: PoolClient, settings: SandboxSettings, orderId: string,
  audit: (action: string, target: string) => Promise<void>, fetchImpl?: typeof fetch) {
  const order = (await c.query<PreviewOrder>(`SELECT * FROM eps_sandbox_top_ups
    WHERE id=$1 AND customer_id=$2 FOR UPDATE`, [uuid(orderId), settings.customerId])).rows[0];
  if (!order) throw new ApiError(404, 'Sandbox top-up not found');
  if (order.state !== 'pending') return publicOrder(order);

  let verification;
  try {
    verification = await verifySandboxCheckout(settings.merchant, {
      currency: 'BDT', amountPaisa: order.amount_bdt_minor, merchantTransactionId: order.merchant_reference
    }, fetchImpl);
  } catch {
    throw new ApiError(502, 'EPS sandbox could not verify this top-up');
  }
  if (!verification.verified) {
    if (['failed', 'cancelled', 'canceled', 'expired'].includes(verification.status.toLowerCase())) {
      const failed = (await c.query<PreviewOrder>(`UPDATE eps_sandbox_top_ups SET state='failed'
        WHERE id=$1 RETURNING *`, [order.id])).rows[0];
      return publicOrder(failed);
    }
    return { ...publicOrder(order), paymentStatus: verification.status };
  }
  if (!verification.currencyConfirmed || !verification.storeConfirmed) {
    throw new ApiError(502, 'EPS sandbox has not confirmed the charge currency and merchant store');
  }

  const control = (await c.query('SELECT balance_enabled, maintenance FROM development_control WHERE id=true FOR SHARE')).rows[0];
  if (control?.balance_enabled !== true || control?.maintenance !== false) {
    throw new ApiError(503, 'Preview balance unavailable');
  }
  await c.query('SELECT id FROM customers WHERE id=$1 FOR UPDATE', [settings.customerId]);
  const credited = (await c.query<PreviewOrder>(`UPDATE eps_sandbox_top_ups
    SET state='credited', eps_payment_reference=$2 WHERE id=$1 RETURNING *`,
    [order.id, verification.epsTransactionId])).rows[0];
  await c.query(`INSERT INTO dev_balance_events (customer_id,actor_id,delta_minor,reason,idempotency_key)
    VALUES($1,$1,$2,$3,$4)`, [settings.customerId, order.amount_aed_minor, `TEST-EPS-${order.id}`, order.id]);
  await audit('eps.sandbox.top_up.credited', order.id);
  return publicOrder(credited);
}
