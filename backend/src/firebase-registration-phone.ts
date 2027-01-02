import {getApps, initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {ApiError} from './security.ts';

type PhoneClaims = {
  phone_number?: string;
  auth_time: number;
  firebase?: {sign_in_provider?: string};
};
type VerifyIdToken = (token: string, projectId: string) => Promise<PhoneClaims>;

const authAppName = 'gmuae-registration-phone';

async function verifyWithFirebase(token: string, projectId: string): Promise<PhoneClaims> {
  const app = getApps().find(candidate => candidate.name === authAppName)
    ?? initializeApp({projectId}, authAppName);
  if(app.options.projectId !== projectId)throw new ApiError(503,'Phone verification unavailable');
  return getAuth(app).verifyIdToken(token);
}

export async function verifyRegistrationPhone(
  token: unknown,
  mobile: string,
  env: NodeJS.ProcessEnv = process.env,
  verifyIdToken: VerifyIdToken = verifyWithFirebase
): Promise<boolean> {
  const enabled = env.GM265_FIREBASE_PHONE_VERIFICATION_ENABLED === 'true';
  if(!enabled && token === undefined)return false;
  const projectId = env.FIREBASE_PROJECT_ID?.trim();
  if(!enabled || env.RENDER_SERVICE_NAME !== 'global-money-uae-staging-204' ||
     !projectId || env.FIREBASE_AUTH_EMULATOR_HOST !== undefined){
    throw new ApiError(503,'Phone verification unavailable');
  }
  if(typeof token !== 'string' || token.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)){
    throw new ApiError(401,'Verify your UAE mobile number first');
  }
  let claims: PhoneClaims;
  try {
    claims = await verifyIdToken(token, projectId);
  } catch(error) {
    const code = (error as {code?: string} | null)?.code;
    if(error instanceof ApiError || code === 'auth/internal-error' || code === 'app/network-error'){
      throw new ApiError(503,'Phone verification unavailable');
    }
    throw new ApiError(401,'Verify your UAE mobile number again');
  }
  const age = Math.floor(Date.now() / 1000) - claims.auth_time;
  if(claims.firebase?.sign_in_provider !== 'phone' || claims.phone_number !== mobile ||
     !Number.isInteger(claims.auth_time) || age < -30 || age > 600){
    throw new ApiError(401,'Verify your UAE mobile number again');
  }
  return true;
}
