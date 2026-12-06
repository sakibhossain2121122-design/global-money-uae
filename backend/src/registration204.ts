import type {PoolClient} from 'pg';
import {ApiError, text, password, hashPassword, verifyPassword, token, digest, uuid, Limiter} from './security.ts';
export function mobile204(value:unknown):string {
 let m=text(value,9,24).replace(/[\s()-]/g,'');
 if(/^05\d{8}$/.test(m))m='+971'+m.slice(1);
 else if(/^5\d{8}$/.test(m))m='+971'+m;
 else if(/^9715\d{8}$/.test(m))m='+'+m;
 if(!/^\+9715[024568]\d{7}$/.test(m))throw new ApiError(400,'Valid UAE mobile required');
 return m;
}
export function stagingRegistrationAllowed(env:NodeJS.ProcessEnv=process.env){
 return env.GM204_ADMIN_REGISTRATION_ENABLED==='true' && env.GM204_PILOT_AUTH_ENABLED==='true' && env.DEVELOPMENT_EDITION_ENABLED==='false' && env.SYNTHETIC_REQUESTS_ENABLED==='false';
}
// Legacy aliases are enabled only in explicit admin-controlled staging mode.
export function unifiedRegistrationPath204(path:string,env:NodeJS.ProcessEnv=process.env):string {
 if(env.GM204_ADMIN_REGISTRATION_ENABLED!=='true')return path;
 if(path==='/v1/dev/auth/register')return '/v1/auth/mobile/register';
 if(path==='/v1/dev/auth/login')return '/v1/auth/mobile/login';
 return path;
}
const limits=new Limiter(5,15*60000);
const dummy=await hashPassword(token());
type Ctx={c:PoolClient,path:string,method:string|undefined,legacy?:boolean,user?:{id:string,role:string},body:()=>Promise<Record<string,unknown>>,audit:(action:string,target?:string|null)=>Promise<void>};
export async function registration204({c,path,method,user,body,audit,legacy=false}:Ctx){
 if(!stagingRegistrationAllowed())throw new ApiError(503,'Staging registration unavailable');
 const ident=(await c.query('SELECT current_database() AS db,current_user AS role')).rows[0];
 if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app')throw new ApiError(503,'Staging registration unavailable');
 const admin=path.startsWith('/v1/admin/');
 if(admin&&user?.role!=='admin')throw new ApiError(403,'Administrator required');
 if(path==='/v1/admin/registration-settings'){
  if(method==='GET')return {status:200,data:(await c.query('SELECT enabled FROM gm204_registration_control WHERE id=true')).rows};
  if(method==='PATCH'){
   const b=await body();if(typeof b.enabled!=='boolean')throw new ApiError(400,'Boolean required');
   const r=await c.query('UPDATE gm204_registration_control SET enabled=$1 WHERE id=true RETURNING enabled',[b.enabled]);
   if(!r.rowCount)throw new ApiError(503,'Registration configuration unavailable');
   await audit('registration.settings.update');return {status:200,data:{ok:true}};
  }
 }
 if(path==='/v1/admin/registration-applications'){
  if(method==='GET')return {status:200,data:(await c.query('SELECT id,mobile,name,status,created_at,reviewed_at FROM gm204_registration_applications ORDER BY created_at DESC LIMIT 100')).rows};
  if(method==='PATCH'){
   const b=await body(),id=uuid(b.id);
   if(b.status!=='approved'&&b.status!=='rejected')throw new ApiError(400,'Invalid review');
   const a=(await c.query('SELECT * FROM gm204_registration_applications WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(!a||a.status!=='pending')throw new ApiError(409,'Pending application required');
   if(b.status==='approved'){
    if(b.reviewConfirmed!==true)throw new ApiError(400,'Independent review required');
    // Do not overwrite any existing account. Only create a new staging customer.
    const existing=await c.query('SELECT id FROM customers WHERE uae_mobile=$1 LIMIT 1',[a.mobile]);
    if(existing.rowCount)throw new ApiError(409,'Existing customer; reject this application');
    const inserted=await c.query('INSERT INTO customers(email,password_hash,name,uae_mobile) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',[a.mobile.slice(1)+'@gm204-pending.invalid',a.password_hash,a.name,a.mobile]);
    if(!inserted.rowCount)throw new ApiError(409,'Existing customer');
    await audit('registration.customer.approved',inserted.rows[0].id);
   }
   await c.query('UPDATE gm204_registration_applications SET status=$1,password_hash=NULL,reviewed_at=now() WHERE id=$2',[b.status,id]);
   await audit('registration.application.'+b.status,id);return {status:200,data:{ok:true}};
  }
 }
 if(method==='POST'&&path==='/v1/auth/mobile/register'){
  const control=(await c.query('SELECT enabled FROM gm204_registration_control WHERE id=true FOR SHARE')).rows[0];
  const maintenance=(await c.query('SELECT maintenance FROM development_control WHERE id=true')).rows[0];
  if(control?.enabled!==true||maintenance?.maintenance!==false)throw new ApiError(503,'Registration closed');
  const b=await body(),mobile=mobile204(b.mobile),name=text(b.name),pass=password(b.password);
  // Legacy UI explicitly consents to sample-only data, not real KYC. No identity verification.
  const consent=legacy ? b.sampleOnly===true && ['SAMPLE-UAE-ID','SAMPLE-PASSPORT'].includes(String(b.fixture)) && (b.email===undefined||b.email===''||(typeof b.email==='string'&&b.email.toLowerCase().endsWith('.invalid'))) : b.acceptUnverified===true;
  if(!consent||pass!==b.confirmPassword)throw new ApiError(400,'Consent and matching passwords required');
  if(!limits.allow(digest(mobile)))throw new ApiError(429,'Try again later');
  const hash=await hashPassword(pass);
  if(process.env.GM260_AUTO_PREVIEW_REGISTRATION==='true' && !legacy){

   const fixture=b.fixture;

   if(fixture!==undefined &&
      !['SAMPLE-UAE-ID','SAMPLE-PASSPORT']
      .includes(String(fixture)))
    throw new ApiError(400,'Invalid sample document');

   if(Object.keys(b).some(k=>![
    'name','mobile','password',
    'confirmPassword','acceptUnverified','fixture'
   ].includes(k)))
    throw new ApiError(400,'Unsupported registration field');

   if(fixture!==undefined){
    const settings=(await c.query(
     'SELECT kyc_enabled FROM development_control WHERE id=true'
    )).rows[0];

    if(process.env.GM260_SAMPLE_KYC_ENABLED!=='true' ||
       settings?.kyc_enabled!==true)
     throw new ApiError(503,'Sample verification unavailable');
   }

   const r=await c.query(
    `INSERT INTO customers(email,password_hash,name,uae_mobile)
     VALUES($1,$2,$3,$4)
     ON CONFLICT DO NOTHING RETURNING id`,
    [mobile.slice(1)+'@gm260-preview.invalid',hash,name,mobile]
   );
   if(!r.rowCount)
    throw new ApiError(409,'Account unavailable; use existing login');

   await audit('gm260.preview.customer.created',r.rows[0].id);

   if(fixture!==undefined){
    const sample=await c.query(
     'INSERT INTO dev_kyc(customer_id,fixture) VALUES($1,$2) RETURNING id',
     [r.rows[0].id,fixture]
    );

    await audit(
     'gm260.sample.kyc.submit',
     sample.rows[0].id
    );
   }

   return {status:201,data:{
    ok:true,
    accountCreated:true,
    reviewRequired:false,
    customerId:r.rows[0].id,
    phoneVerified:false,
    identityVerified:false,
    financialServicesEnabled:false
   }};
  }
  // Identical public response on duplicate; no existing credential changed.
  const r=await c.query('INSERT INTO gm204_registration_applications(mobile,name,password_hash) SELECT $1,$2,$3 WHERE NOT EXISTS(SELECT 1 FROM customers WHERE uae_mobile=$1) ON CONFLICT DO NOTHING RETURNING id',[mobile,name,hash]);
  if(r.rowCount)await audit('registration.application.created',r.rows[0].id);
  return {status:202,data:{ok:true,reviewRequired:true,phoneVerified:false,identityVerified:false,financialServicesEnabled:false}};
 }
 if(method==='POST'&&path==='/v1/auth/mobile/login'){
  const maintenance=(await c.query('SELECT maintenance FROM development_control WHERE id=true')).rows[0];
  if(maintenance?.maintenance!==false)throw new ApiError(503,'Login unavailable');
  const b=await body(),mobile=mobile204(b.mobile),pass=password(b.password);
  if(!limits.allow('login:'+digest(mobile)))throw new ApiError(429,'Try again later');
  const rows=(await c.query("SELECT id,password_hash FROM customers WHERE uae_mobile=$1 AND email LIKE '%.invalid' AND role='customer' AND status='active'",[mobile])).rows;
  const u=rows.length===1?rows[0]:null;
  if(!await verifyPassword(pass,u?.password_hash??dummy)||!u)throw new ApiError(401,'Invalid credentials or approval required');
  const bearer=token();await c.query("INSERT INTO sessions(token_hash,customer_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[digest(bearer),u.id]);
  await audit('registration.customer.login',u.id);return {status:200,data:{token:bearer,expiresIn:28800}};
 }
 throw new ApiError(404,'Not found');
}
