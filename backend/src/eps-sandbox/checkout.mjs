import { createEPSHash } from './security.mjs';
import { getSandboxToken } from './transport.mjs';

const API_ORIGIN = 'https://sandboxpgapi.eps.com.bd';
const CHECKOUT_ORIGIN = 'https://sandboxpg.eps.com.bd';
const CUSTOMER_FIELDS = [
  'customerName', 'customerEmail', 'customerAddress', 'customerCity',
  'customerState', 'customerPostcode', 'customerCountry', 'customerPhone'
];

function amountInPaisa(value) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) return null;
  const amount = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
  return amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null;
}

function paymentOrder(order) {
  const { merchantTransactionId, amountPaisa } = order;
  if (typeof merchantTransactionId !== 'string' || !/^\d{10,}$/.test(merchantTransactionId) ||
      !Number.isSafeInteger(amountPaisa) || amountPaisa <= 0 ||
      amountInPaisa(amountPaisa / 100) !== amountPaisa || order.currency !== 'BDT') {
    throw new Error('Invalid EPS sandbox payment order');
  }
  return { merchantTransactionId, amountPaisa };
}

function secureUrl(value) {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Invalid EPS checkout or return URL');
  }
  return url;
}

async function request(config, url, method, reference, body, fetchImpl) {
  const { token } = await getSandboxToken(config, fetchImpl);
  let response;
  try {
    response = await fetchImpl(url.href, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-hash': createEPSHash(reference, config.hashKey),
        Authorization: `Bearer ${token}`
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    throw new Error('EPS sandbox payment request failed');
  }
  if (!response.ok) throw new Error(`EPS sandbox payment returned HTTP ${response.status}`);

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('EPS sandbox payment response is invalid');
  }
  if (!result || typeof result !== 'object' || Array.isArray(result) ||
      result.ErrorCode || result.ErrorMessage || result.errorCode || result.errorMessage) {
    throw new Error('EPS sandbox payment request was rejected');
  }
  return result;
}

export async function initializeSandboxCheckout(config, order, fetchImpl = globalThis.fetch) {
  const { merchantTransactionId, amountPaisa } = paymentOrder(order);
  const required = [config.merchantId, config.storeId, order.customerOrderId,
    order.productName, ...CUSTOMER_FIELDS.map(field => order.customer?.[field])];
  if (required.some(value => typeof value !== 'string' || !value.trim())) {
    throw new Error('Missing EPS sandbox checkout fields');
  }

  const url = new URL('/v1/EPSEngine/InitializeEPS', API_ORIGIN);
  const body = {
    merchantId: config.merchantId,
    storeId: config.storeId,
    customerOrderId: order.customerOrderId,
    merchantTransactionId,
    transactionTypeId: 2,
    totalAmount: amountPaisa / 100,
    successUrl: secureUrl(order.returnUrls?.success).href,
    failUrl: secureUrl(order.returnUrls?.fail).href,
    cancelUrl: secureUrl(order.returnUrls?.cancel).href,
    productName: order.productName,
    ...Object.fromEntries(CUSTOMER_FIELDS.map(field => [field, order.customer[field]]))
  };
  const result = await request(config, url, 'POST', merchantTransactionId, body, fetchImpl);
  const redirect = secureUrl(result.RedirectURL);
  if (redirect.origin !== CHECKOUT_ORIGIN ||
      typeof result.TransactionId !== 'string' || !result.TransactionId.trim()) {
    throw new Error('EPS did not return a sandbox checkout');
  }
  return { merchantTransactionId, checkoutId: result.TransactionId, checkoutUrl: redirect.href };
}

export async function verifySandboxCheckout(config, order, fetchImpl = globalThis.fetch) {
  const { merchantTransactionId, amountPaisa } = paymentOrder(order);
  const url = new URL('/v1/EPSEngine/CheckMerchantTransactionStatus', API_ORIGIN);
  url.searchParams.set('merchantTransactionId', merchantTransactionId);
  const result = await request(config, url, 'GET', merchantTransactionId, undefined, fetchImpl);
  if (result.MerchantTransactionId !== merchantTransactionId ||
      amountInPaisa(result.TotalAmount) !== amountPaisa ||
      (result.StoreId !== undefined && result.StoreId !== config.storeId) ||
      (result.Currency !== undefined && result.Currency !== 'BDT')) {
    throw new Error('EPS sandbox verification does not match the payment order');
  }
  if (typeof result.Status !== 'string' || !result.Status.trim()) throw new Error('EPS sandbox payment status is missing');
  if (result.Status !== 'Success') return { status: result.Status, verified: false };
  if (typeof result.EpsTransactionId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(result.EpsTransactionId)) {
    throw new Error('EPS sandbox transaction reference is missing or invalid');
  }
  return {
    status: result.Status,
    verified: true,
    merchantTransactionId,
    epsTransactionId: result.EpsTransactionId,
    amountPaisa,
    currencyConfirmed: result.Currency === 'BDT',
    storeConfirmed: result.StoreId === config.storeId
  };
}
