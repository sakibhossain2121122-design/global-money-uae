import { getToken } from './auth.mjs';

const TOKEN_URL = 'https://sandboxpgapi.eps.com.bd/v1/Auth/GetToken';
const REQUEST_TIMEOUT_MS = 8000;

export async function getSandboxToken(config, fetchImpl = globalThis.fetch) {
  return getToken(config, async ({ method, headers, body }) => {
    let response;
    try {
      response = await fetchImpl(TOKEN_URL, {
        method,
        headers,
        body: JSON.stringify(body),
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
    } catch {
      throw new Error('EPS sandbox authentication request failed');
    }

    if (!response.ok) {
      throw new Error(`EPS sandbox authentication returned HTTP ${response.status}`);
    }

    try {
      return await response.json();
    } catch {
      throw new Error('EPS sandbox authentication response is invalid');
    }
  });
}
