import assert from 'node:assert/strict';
import test from 'node:test';
import { getSandboxToken } from '../src/eps-sandbox/transport.mjs';

const config = {
  userName: 'sandbox-fixture',
  password: 'fixture-password',
  hashKey: 'fixture-hash-key'
};

test('authenticates only at the fixed EPS sandbox URL with redirects disabled', async () => {
  const providerResult = {
    token: 'fixture-token',
    expireDate: new Date(Date.now() + 60_000).toISOString()
  };
  let requests = 0;

  const token = await getSandboxToken(config, async (url, request) => {
    requests++;
    assert.equal(url, 'https://sandboxpgapi.eps.com.bd/v1/Auth/GetToken');
    assert.equal(request.method, 'POST');
    assert.equal(request.redirect, 'error');
    assert.equal(request.cache, 'no-store');
    assert.ok(request.signal instanceof AbortSignal);
    assert.match(request.headers['x-hash'], /^[A-Za-z0-9+/]{86}==$/);
    assert.deepEqual(JSON.parse(request.body), {
      userName: config.userName,
      password: config.password
    });
    return Response.json(providerResult);
  });

  assert.deepEqual(token, providerResult);
  assert.equal(requests, 1);
});

test('rejects missing sandbox configuration before sending a request', async () => {
  await assert.rejects(
    getSandboxToken({}, () => assert.fail('A request was sent')),
    /Missing merchant configuration/
  );
});

test('reports HTTP errors without disclosing the response body', async () => {
  await assert.rejects(
    getSandboxToken(config, async () => new Response('private provider body', { status: 401 })),
    { message: 'EPS sandbox authentication returned HTTP 401' }
  );
});

test('reports a transport failure without disclosing its underlying details', async () => {
  await assert.rejects(
    getSandboxToken(config, async () => { throw new Error('private transport details'); }),
    { message: 'EPS sandbox authentication request failed' }
  );
});

test('rejects invalid JSON and expired provider tokens', async () => {
  await assert.rejects(
    getSandboxToken(config, async () => new Response('not JSON')),
    /response is invalid/
  );
  await assert.rejects(
    getSandboxToken(config, async () => Response.json({
      token: 'expired-fixture',
      expireDate: '2000-01-01T00:00:00Z'
    })),
    /EPS authentication failed/
  );
});
