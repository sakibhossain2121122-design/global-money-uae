import { readFile } from 'node:fs/promises';
import { createPrivateKey } from 'node:crypto';

export async function loadFirebaseConfig(env: NodeJS.ProcessEnv = process.env) {
  if (env.GM264_PUSH_ENABLED !== 'true') return null;
  const projectId = env.FIREBASE_PROJECT_ID;
  if (projectId !== 'global-money-uae' ||
      env.GOOGLE_APPLICATION_CREDENTIALS !== '/etc/secrets/firebase-service-account.json') {
    throw new Error('Firebase configuration unavailable');
  }
  try {
    const data = JSON.parse(await readFile(env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
    if (data.type !== 'service_account' || data.project_id !== projectId ||
        typeof data.client_email !== 'string' ||
        !data.client_email.endsWith('@global-money-uae.iam.gserviceaccount.com') ||
        typeof data.private_key !== 'string') throw new Error('Invalid credentials');
    const privateKey = createPrivateKey(data.private_key);
    if (privateKey.asymmetricKeyType !== 'rsa') throw new Error('Invalid key');
    return { projectId, clientEmail: data.client_email as string, privateKey };
  } catch {
    throw new Error('Firebase credentials unavailable');
  }
}
