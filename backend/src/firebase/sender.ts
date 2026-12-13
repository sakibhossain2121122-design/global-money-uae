import { sign } from 'node:crypto';
import { loadFirebaseConfig } from './config.ts';

export async function sendTestPush(token: string, env: NodeJS.ProcessEnv = process.env, request: typeof fetch = fetch): Promise<void> {
  return sendPreviewPush(token, 'Test notification', env, request);
}

// Broadcast callers must independently enforce admin authorization and recipient consent.
export async function sendCustomerPush(token: string, message: string, env: NodeJS.ProcessEnv = process.env, request: typeof fetch = fetch): Promise<void> {
  if (env.GM264_CUSTOMER_PUSH_ENABLED !== 'true') throw new Error('Customer push disabled');
  if (typeof message !== 'string' || !message.trim() || message.length > 500) throw new Error('Invalid notification message');
  return sendPreviewPush(token, message.trim(), env, request);
}

async function sendPreviewPush(token: string, message: string, env: NodeJS.ProcessEnv, request: typeof fetch): Promise<void> {
  const config = await loadFirebaseConfig(env).catch(() => {
    console.warn(JSON.stringify({
      event: 'push.config.failed'
    }));
    throw new Error('Firebase configuration unavailable');
  });
  if (!config) throw new Error('Push disabled');
  if (typeof token !== 'string' || token.length < 20 || token.length > 4096 || /\s/.test(token)) throw new Error('Invalid device token');
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = encode({alg:'RS256',typ:'JWT'}) + '.' + encode({iss:config.clientEmail,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+300});
  const assertion = unsigned + '.' + sign('RSA-SHA256', Buffer.from(unsigned), config.privateKey).toString('base64url');
  const auth = await request('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
  if (!auth.ok) {
    console.warn(JSON.stringify({
      event: 'push.oauth.failed',
      status: auth.status
    }));
    throw new Error('Push authentication failed');
  }
  const credentials = await auth.json() as {access_token?:unknown};
  if (typeof credentials.access_token !== 'string' || !credentials.access_token) throw new Error('Push authentication failed');
  const response = await request('https://fcm.googleapis.com/v1/projects/global-money-uae/messages:send',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+credentials.access_token,'Content-Type':'application/json'},body:JSON.stringify({message:{token,notification:{title:'GLOBAL MONEY UAE Preview',body:message},android:{ttl:'60s'}}})});
  if (!response.ok) {
    console.warn(JSON.stringify({
      event: 'push.fcm.failed',
      status: response.status
    }));
    throw new Error('Push delivery request failed');
  }
  console.info(JSON.stringify({
    event: 'push.fcm.accepted',
    deviceDeliveryVerified: false
  }));
}
