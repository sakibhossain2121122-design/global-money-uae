import { createEPSHash } from './security.mjs';

export async function getToken(config, transport) {
  const { userName, password, hashKey } = config;

  if (!userName || !password || !hashKey) {
    throw new Error('Missing merchant configuration');
  }

  if (typeof transport !== 'function') {
    throw new Error('Offline transport required');
  }

  const result = await transport({
    method: 'POST',
    path: '/v1/Auth/GetToken',
    headers: {
      'Content-Type': 'application/json',
      'x-hash': createEPSHash(userName, hashKey)
    },
    body: { userName, password }
  });

  if (result?.errorCode || result?.errorMessage ||
      typeof result?.token !== 'string' ||
      !result.token.trim() ||
      !Number.isFinite(Date.parse(result.expireDate)) ||
      Date.parse(result.expireDate) <= Date.now()) {
    throw new Error('EPS authentication failed');
  }

  return {
    token: result.token,
    expireDate: result.expireDate
  };
}
