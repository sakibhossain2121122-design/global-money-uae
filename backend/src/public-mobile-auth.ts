import type {PoolClient} from 'pg';
import {ApiError,Limiter,digest,hashPassword,password,text,token,verifyPassword} from './security.ts';

export type PhoneVerifier={start:(mobile:string)=>Promise<void>;check:(mobile:string,code:string)=>Promise<boolean>};
export function uaeMobile(value:unknown):string{
 let mobile=text(value,9,13);
 if(/^05[024568][0-9]{7}$/.test(mobile))mobile='+971'+mobile.slice(1);
 if(!/^\+9715[024568][0-9]{7}$/.test(mobile))throw new ApiError(400,'Valid UAE mobile required');
 return mobile;
}
export function twilioVerifier(env:NodeJS.ProcessEnv=process.env,request:typeof fetch=fetch):PhoneVerifier{
 const service=env.GM204_VERIFY_SERVICE_SID??'',key=env.GM204_VERIFY_API_KEY_SID??'',secret=env.GM204_VERIFY_API_KEY_SECRET??'';
 if(!/^VA[0-9a-fA-F]{32}$/.test(service)||!/^SK[0-9a-fA-F]{32}$/.test(key)||!secret)throw new ApiError(503,'Phone verification unavailable');
 async function call(endpoint:'Verifications'|'VerificationCheck',values:Record<string,string>){
  let response:Response;
  try{response=await request('https://verify.twilio.com/v2/Services/'+service+'/'+endpoint,{method:'POST',redirect:'error',headers:{Authorization:'Basic '+Buffer.from(key+':'+secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(values),signal:AbortSignal.timeout(8000)});}
  catch{throw new ApiError(503,'Phone verification unavailable');}
  if(endpoint==='VerificationCheck'&&[400,404].includes(response.status))return null;
  if(response.status===429)throw new ApiError(429,'Try again later');
  if(!response.ok)throw new ApiError(503,'Phone verification unavailable');
  try{return await response.json() as Record<string,unknown>;}catch{throw new ApiError(503,'Phone verification unavailable');}
 }
 return {
  async start(mobile){const r=await call('Verifications',{To:mobile,Channel:'sms'});if(r?.status!=='pending'||r.to!==mobile||r.service_sid!==service)throw new ApiError(503,'Phone verification unavailable');},
  async check(mobile,code){const r=await call('VerificationCheck',{To:mobile,Code:code});return r?.status==='approved'&&r.valid===true&&r.to===mobile&&r.service_sid===service;}
 };
}
const startLimits=new Limiter(3,15*60_000),checkLimits=new Limiter(5,15*60_000),loginLimits=new Limiter(10,15*60_000);
const dummyHash=await hashPassword(token());
export const publicMobilePaths=['/v1/auth/mobile/start','/v1/auth/mobile/register','/v1/auth/mobile/login'];
type Context={c:PoolClient;path:string;body:()=>Promise<Record<string,unknown>>;audit:(a:string,t?:string|null)=>Promise<void>;verifier?:PhoneVerifier;trustedCountry?:()=>Promise<string|null>;env?:NodeJS.ProcessEnv};
export async function publicMobileAuth({c,path,body,audit,verifier,trustedCountry,env=process.env}:Context){
 // New accounts are isolated, unspendable staging accounts. Do not activate on production.
 if(env.GM204_PUBLIC_MOBILE_ACCOUNTS_ENABLED!=='true'||env.GM204_PILOT_AUTH_ENABLED!=='true'||env.DEVELOPMENT_EDITION_ENABLED==='true'||env.SYNTHETIC_REQUESTS_ENABLED==='true')throw new ApiError(503,'Public registration unavailable');
 const identity=(await c.query('SELECT current_database() AS db,current_user AS role')).rows[0];
 if(identity?.db!=='gm204_staging'||identity?.role!=='gm_app')throw new ApiError(503,'Public registration unavailable');
 const control=(await c.query('SELECT maintenance FROM development_control WHERE id=true')).rows[0];
 if(!control||control.maintenance!==false)throw new ApiError(503,'Service unavailable');
 if(path!=='/v1/auth/mobile/login'&&env.GM204_PUBLIC_REGISTRATION_ENABLED!=='true')throw new ApiError(503,'Public registration unavailable');
 // Country must come from a reviewed server-side location service, never a client header or form field.
 if(path!=='/v1/auth/mobile/login'){
  if(!trustedCountry)throw new ApiError(503,'Country verification unavailable');
  if(await trustedCountry()!=='AE')throw new ApiError(403,'Registration is available only in UAE');
 }
 const otpRequired=env.GM204_PUBLIC_OTP_REQUIRED!=='false';
 const b=await body(),mobile=uaeMobile(b.mobile);
 const verifiedMail=mobile.slice(1)+'@verified-mobile.invalid';
 const unverifiedMail=mobile.slice(1)+'@unverified-mobile.invalid';
 const mail=otpRequired?verifiedMail:unverifiedMail;
 if(path==='/v1/auth/mobile/start'){
  if(!otpRequired)throw new ApiError(503,'SMS verification is not enabled');
  if(b.consent!==true)throw new ApiError(400,'SMS verification consent required');
  if(!startLimits.allow(digest(mobile)))throw new ApiError(429,'Try again later');
  await (verifier??twilioVerifier(env)).start(mobile);
  return {status:202,data:{verificationRequested:true,phoneVerified:false}};
 }
 if(path==='/v1/auth/mobile/register'){
  const name=text(b.name),pass=password(b.password);
  if(pass!==b.confirmPassword)throw new ApiError(400,'Passwords do not match');
  if(!checkLimits.allow(digest(mobile)))throw new ApiError(429,'Try again later');
  if(otpRequired){
   if(typeof b.code!=='string'||!/^\d{6}$/.test(b.code))throw new ApiError(400,'Valid verification code required');
   if(!await (verifier??twilioVerifier(env)).check(mobile,b.code))throw new ApiError(400,'Verification failed');
  }else if(b.acceptUnverified!==true)throw new ApiError(400,'Unverified account consent required');
  const hash=await hashPassword(pass);
  const row=(await c.query('INSERT INTO customers(email,password_hash,name,uae_mobile) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',[mail,hash,name,mobile])).rows[0];
  if(!row)throw new ApiError(409,'Account already exists; sign in or contact support');
  await audit(otpRequired?'account.mobile.verified.register':'account.mobile.unverified.register',row.id);
  return {status:201,data:{ok:true,phoneVerified:otpRequired,identityVerified:false,financialServicesEnabled:false}};
 }
 if(path==='/v1/auth/mobile/login'){
  if(!loginLimits.allow(digest(mobile)))throw new ApiError(429,'Try again later');
  const pass=password(b.password);
  const row=(await c.query("SELECT id,password_hash FROM customers WHERE uae_mobile=$1 AND email IN ($2,$3) AND role='customer' AND status='active'",[mobile,verifiedMail,unverifiedMail])).rows[0];
  if(!await verifyPassword(pass,row?.password_hash??dummyHash)||!row)throw new ApiError(401,'Invalid credentials');
  const bearer=token();
  await c.query("INSERT INTO sessions(token_hash,customer_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[digest(bearer),row.id]);
  await audit('account.mobile.login',row.id);
  return {status:200,data:{token:bearer,expiresIn:28800}};
 }
 throw new ApiError(404,'Not found');
}
