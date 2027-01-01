import assert from 'node:assert/strict';
import test from 'node:test';
import { initializeSandboxCheckout, verifySandboxCheckout } from '../src/eps-sandbox/checkout.mjs';
import { createEPSHash } from '../src/eps-sandbox/security.mjs';
import { createPreviewCredit } from '../src/eps-sandbox/preview-credit.mjs';

const config = {
  userName: 'test-user', password: 'fixture', hashKey: 'fixture',
  merchantId: 'test-merchant', storeId: 'test-store'
};
const order = {
  merchantTransactionId: '20270101000000001', customerOrderId: 'order-one',
  currency: 'BDT', amountPaisa: 33_000, walletCreditMinor: 1_000, productName: 'Demo Add Money',
  customer: {
    customerName: 'Demo Customer', customerEmail: 'customer@example.test',
    customerAddress: 'Demo Address', customerCity: 'Dhaka', customerState: 'Dhaka',
    customerPostcode: '1000', customerCountry: 'BD', customerPhone: '00000000000'
  },
  returnUrls: {
    success: 'https://example.test/success', fail: 'https://example.test/fail',
    cancel: 'https://example.test/cancel'
  }
};
const confirmation = {
  MerchantTransactionId: order.merchantTransactionId, EpsTransactionId: 'payment-one',
  Status: 'Success', TotalAmount: '330.00', Currency: 'BDT', StoreId: config.storeId
};

function provider(report = confirmation, redirect = 'https://sandboxpg.eps.com.bd/PG?data=test') {
  const calls = [];
  async function fetch(url, options) {
    const endpoint = new URL(url);
    calls.push({ endpoint, options });
    switch (endpoint.pathname) {
      case '/v1/Auth/GetToken':
        return Response.json({ token: 'test-token', expireDate: new Date(Date.now() + 60_000).toISOString() });
      case '/v1/EPSEngine/InitializeEPS':
        return Response.json({ TransactionId: 'checkout-one', RedirectURL: redirect });
      case '/v1/EPSEngine/CheckMerchantTransactionStatus':
        return Response.json(report);
      default:
        throw new Error('Unexpected request');
    }
  }
  return { calls, fetch };
}

test('sends the documented sandbox initialization and verification requests', async () => {
  const { calls, fetch } = provider();
  const checkout = await initializeSandboxCheckout(config, order, fetch);
  const result = await verifySandboxCheckout(config, order, fetch);
  assert.equal(checkout.checkoutUrl, 'https://sandboxpg.eps.com.bd/PG?data=test');
  assert.equal(result.verified, true);
  assert.ok(calls.every(call => call.endpoint.origin === 'https://sandboxpgapi.eps.com.bd'));
  const init = calls[1].options;
  const body = JSON.parse(init.body);
  assert.equal(init.method, 'POST');
  assert.equal(body.transactionTypeId, 2);
  assert.equal(body.merchantId, config.merchantId);
  assert.equal(body.storeId, config.storeId);
  assert.equal(body.totalAmount, 330);
  assert.equal(init.headers.Authorization, 'Bearer test-token');
  assert.equal(init.headers['x-hash'], createEPSHash(order.merchantTransactionId, config.hashKey));
  assert.equal(init.redirect, 'error');
  const verification = calls[3];
  assert.equal(verification.options.method, 'GET');
  assert.equal(verification.options.body, undefined);
  assert.equal(verification.endpoint.searchParams.get('merchantTransactionId'), order.merchantTransactionId);
});

test('rejects production checkout links and invalid callback URLs', async () => {
  const { calls, fetch } = provider(confirmation, 'https://pg.eps.com.bd/PG?data=test');
  await assert.rejects(initializeSandboxCheckout(config, order, fetch), /sandbox checkout/);
  const count = calls.length;
  await assert.rejects(initializeSandboxCheckout(config, {
    ...order, returnUrls: { ...order.returnUrls, success: 'http://example.test/success' }
  }, fetch), /Invalid EPS checkout or return URL/);
  assert.equal(calls.length, count);
});

test('does not credit pending, failed, or mismatched payments', async () => {
  const credit = createPreviewCredit(order);
  for (const Status of ['Pending', 'Failed']) {
    const { fetch } = provider({ ...confirmation, Status });
    const result = await verifySandboxCheckout(config, order, fetch);
    assert.equal(result.verified, false);
    assert.equal(credit(result).balanceMinor, 0);
  }
  for (const fields of [{ TotalAmount: '329.99' }, { Currency: 'AED' },
    { MerchantTransactionId: '20270101000000002' }, { StoreId: 'other-store' }]) {
    const { fetch } = provider({ ...confirmation, ...fields });
    await assert.rejects(verifySandboxCheckout(config, order, fetch), /does not match/);
  }
});

test('requires currency and store confirmation before crediting the preview balance', async () => {
  const { Currency, StoreId, ...report } = confirmation;
  const { fetch } = provider(report);
  const result = await verifySandboxCheckout(config, order, fetch);
  assert.equal(result.currencyConfirmed, false);
  assert.equal(result.storeConfirmed, false);
  assert.equal(createPreviewCredit(order)(result).balanceMinor, 0);
});

test('credits the original quoted AED amount only once after verified payment', async () => {
  const { fetch } = provider();
  const credit = createPreviewCredit(order);
  const result = await verifySandboxCheckout(config, order, fetch);
  assert.deepEqual(credit(result), { status: 'Credited', balanceMinor: 1_000 });
  assert.deepEqual(credit(result), { status: 'Already credited', balanceMinor: 1_000 });
});
