import { createHmac } from 'node:crypto';

export function createEPSHash(value, key) {
  if (!value || !key) {
    throw new Error('Missing hash input');
  }

  return createHmac('sha512', Buffer.from(key, 'utf8'))
    .update(value, 'utf8')
    .digest('base64');
}
