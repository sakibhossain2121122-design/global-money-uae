import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg, { type PoolClient } from 'pg';
import { createEpsSandboxTopUp, epsSandboxSettings, previewQuote, verifyEpsSandboxTopUp } from '../src/eps-sandbox/top-ups.ts';

const ownerUrl = process.env.EPS_TEST_DATABASE_URL;

test('EPS sandbox settings are opt-in and tied to the named staging service', () => {
  assert.equal(epsSandboxSettings({ EPS_SANDBOX_TOP_UP_ENABLED: 'true' }), undefined);
  assert.equal(epsSandboxSettings({ RENDER_SERVICE_NAME: 'global-money-uae-staging-204' }), undefined);
  assert.deepEqual(previewQuote(1000, 3300), { amountMinor: 1000, amountPaisa: 33000 });
  assert.throws(() => previewQuote(-100, 3300), /Invalid preview AED amount/);
});

test('PostgreSQL posts one preview credit per matched EPS payment', { skip: !ownerUrl }, async () => {
  if (!ownerUrl) return;
  const url = new URL(ownerUrl);
  if (url.hostname !== '127.0.0.1' || !url.pathname.endsWith('_test') || url.search) {
    throw new Error('Use a disposable local PostgreSQL database ending in _test');
  }
  const owner = new pg.Pool({ connectionString: url.href });
  url.username = 'gm_app';
  url.password = '';
  const app = new pg.Pool({ connectionString: url.href });
  async function transaction<T>(fn: (c: PoolClient) => Promise<T>) {
    const c = await app.connect();
    try {
      await c.query('BEGIN');
      const result = await fn(c);
      await c.query('COMMIT');
      return result;
    } catch (error) {
      await c.query('ROLLBACK');
      throw error;
    } finally {
      c.release();
    }
  }

  try {
    const customerId = (await owner.query(`INSERT INTO customers(email,password_hash,name)
      VALUES($1,'fixture','Sandbox customer') RETURNING id`, [`${randomUUID()}@example.test`])).rows[0].id as string;
    const testCustomer = {
      customerName: 'Test Customer', customerEmail: 'buyer@example.test', customerAddress: 'Test Address',
      customerCity: 'Dhaka', customerState: 'Dhaka', customerPostcode: '1000', customerCountry: 'BD',
      customerPhone: '00000000000'
    };
    const settings = epsSandboxSettings({
      EPS_SANDBOX_TOP_UP_ENABLED: 'true', RENDER_SERVICE_NAME: 'global-money-uae-staging-204',
      GM264_ADD_MONEY_TEST_CUSTOMER_ID: customerId,
      EPS_SANDBOX_USERNAME: 'fixture', EPS_SANDBOX_PASSWORD: 'fixture', EPS_SANDBOX_HASH_KEY: 'fixture',
      EPS_SANDBOX_MERCHANT_ID: 'merchant', EPS_SANDBOX_STORE_ID: 'store',
      EPS_SANDBOX_RATE_PAISA_PER_AED: '3300', EPS_SANDBOX_CUSTOMER_JSON: JSON.stringify(testCustomer)
    });
    assert(settings);

    let paymentStatus = 'Pending';
    let store: string | undefined = 'store';
    let initCount = 0;
    const provider = async (input: string | URL | Request) => {
      const endpoint = new URL(String(input));
      switch (endpoint.pathname) {
        case '/v1/Auth/GetToken':
          return Response.json({ token: 'fixture-token', expireDate: new Date(Date.now() + 60_000).toISOString() });
        case '/v1/EPSEngine/InitializeEPS':
          initCount++;
          return Response.json({ TransactionId: 'demo-checkout', RedirectURL: 'https://sandboxpg.eps.com.bd/PG?data=demo' });
        case '/v1/EPSEngine/CheckMerchantTransactionStatus':
          return Response.json({ MerchantTransactionId: endpoint.searchParams.get('merchantTransactionId'),
            EpsTransactionId: randomReference, TotalAmount: '330.00', Status: paymentStatus,
            Currency: 'BDT', StoreId: store });
        default:
          throw new Error('Test attempted an unexpected request');
      }
    };
    const randomReference = randomUUID();
    const payload = { requestKey: randomUUID(), amountAedMinor: 1000, expectedAmountBdtMinor: 33000 };
    const create = (body = payload) => transaction(c => createEpsSandboxTopUp(c, settings, body, provider));
    const total = async () => Number((await app.query(`SELECT coalesce(sum(delta_minor),0) AS minor
      FROM dev_balance_events WHERE customer_id=$1`, [customerId])).rows[0].minor);
    await assert.rejects(create({ ...payload, expectedAmountBdtMinor: 32999 }), /Refresh the sandbox quote/);
    const order = await create();
    assert.equal(order.status, 'pending');
    assert.deepEqual(await create(), order);
    assert.equal(initCount, 1);

    const verify = (id = order.id, config = settings) => transaction(c => verifyEpsSandboxTopUp(c, config, id,
      async (action, target) => { await c.query('INSERT INTO audit_logs(actor_id,action,target) VALUES($1,$2,$3)', [customerId,action,target]); },
      provider));
    await assert.rejects(verify(order.id, { ...settings, customerId: randomUUID() }), /not found/);
    assert.equal((await verify()).status, 'pending');
    assert.equal(await total(), 0);
    paymentStatus = 'Success';
    store = undefined;
    await assert.rejects(verify(), /has not confirmed/);
    assert.equal(await total(), 0);
    store = 'store';
    const results = await Promise.all([verify(), verify()]);
    assert.ok(results.every(result => result.status === 'credited' && result.checkoutUrl === null));
    assert.equal(await total(), 1000);

    const secondOrder = await create({ ...payload, requestKey: randomUUID() });
    await assert.rejects(verify(secondOrder.id), { code: '23505' });
    assert.equal(await total(), 1000);
    const realLedger = await owner.query('SELECT count(*)::int AS n FROM ledger_journals');
    assert.equal(realLedger.rows[0].n, 0);
  } finally {
    await app.end();
    await owner.end();
  }
});
