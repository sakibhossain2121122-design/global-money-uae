import type {PoolClient} from 'pg';
import {gm240Gate,gm240Customer} from './gm240-add-money.ts';
import {randomInt,timingSafeEqual} from 'node:crypto';
import {ApiError,text,email,uuid,password,hashPassword,verifyPassword,digest,token} from './security.ts';
type Context={c:PoolClient;path:string;method:string|undefined;user:{id:string;role:string}|null;body:()=>Promise<Record<string,unknown>>;audit:(a:string,t?:string|null)=>Promise<void>};
export async function development16({c,path,method,user,body,audit}:Context):Promise<{data:unknown;status?:number}|null>{
 if(!path.startsWith('/v1/dev/')&&!path.startsWith('/v1/admin/dev/')&&!(path==='/v1/catalog-logos'&&process.env.GM204_PILOT_AUTH_ENABLED==='true'))return null;
 // Compact APK compatibility: individually invited sample identities, never open enrollment.
 const pilot=process.env.GM204_PILOT_AUTH_ENABLED==='true';
 const pilotRoute=method==='POST'&&['/v1/dev/auth/register','/v1/dev/auth/login'].includes(path);
 const pilotDashboard=pilot&&method==='GET'&&path==='/v1/dev/account';
 const pilotLogos=pilot&&method==='GET'&&path==='/v1/catalog-logos';
 const isolatedPilot=pilot&&(pilotRoute||pilotDashboard||pilotLogos);

 // GM260: isolated sample KYC routes.
 const gm260KycRoute =
  path==='/v1/dev/kyc' ||
  path==='/v1/admin/dev/kyc';

 if(pilot && gm260KycRoute &&
    process.env.GM260_SAMPLE_KYC_ENABLED==='true'){

  if(process.env.GM204_ADMIN_REGISTRATION_ENABLED!=='true' ||
     process.env.DEVELOPMENT_EDITION_ENABLED!=='false' ||
     process.env.SYNTHETIC_REQUESTS_ENABLED!=='false')
   throw new ApiError(503,'Sample KYC unavailable');

  const ident=(await c.query(
   'SELECT current_database() AS db,current_user AS role'
  )).rows[0];

  if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app')
   throw new ApiError(503,'Sample database unavailable');

  if(!user)
   throw new ApiError(401,'Sign in required');

  const settings=(await c.query(
   'SELECT maintenance,kyc_enabled FROM development_control WHERE id=true'
  )).rows[0];

  if(settings?.maintenance!==false ||
     settings?.kyc_enabled!==true)
   throw new ApiError(503,'Sample KYC unavailable');

  if(path==='/v1/admin/dev/kyc'){
   if(user.role!=='admin')
    throw new ApiError(403,'Admin required');

   if(method==='GET'){
    return {data:(await c.query(
     `SELECT k.id,k.customer_id,k.fixture,k.status,
      k.created_at,k.updated_at,c.name,c.uae_mobile,
      COALESCE((
        SELECT json_agg(json_build_object(
          'slot',d.document_slot,
          'mime',d.mime_type,
          'data',encode(d.file_data,'base64')
        ))
        FROM preview_kyc_documents d
        WHERE d.kyc_id=k.id
      ),'[]'::json) AS documents
      FROM dev_kyc k
      JOIN customers c ON c.id=k.customer_id
      ORDER BY k.created_at DESC LIMIT 100`
    )).rows};
   }

   if(method==='PATCH'){
    const b=await body();
    const id=uuid(b.id);

    if(!['sample_verified','sample_rejected']
       .includes(String(b.status)))
     throw new ApiError(400,'Invalid sample status');

    const r=await c.query(
     `UPDATE dev_kyc SET status=$1,
      reviewed_by=$2,updated_at=now()
      WHERE id=$3 AND status='sample_under_review'
      RETURNING id`,
     [b.status,user.id,id]
    );

    if(!r.rowCount)
     throw new ApiError(409,'Pending sample required');

    await audit('gm260.sample.kyc.review',id);

    return {data:{
     ok:true,
     sampleOnly:true,
     identityVerified:false
    }};
   }
  }

  if(path==='/v1/dev/kyc' && method==='POST'){
   if(user.role!=='customer')
    throw new ApiError(403,'Customer required');

   const eligible=await c.query(
    `SELECT id FROM customers
     WHERE id=$1 AND role='customer'
     AND status='active'
     AND email LIKE '%.invalid'`,
    [user.id]
   );

   if(!eligible.rowCount)
    throw new ApiError(403,'Preview customer required');

   const b=await body();

   if(Object.keys(b).some(k=>k!=='fixture') ||
      !['SAMPLE-UAE-ID','SAMPLE-PASSPORT']
      .includes(String(b.fixture)))
    throw new ApiError(400,'Built-in sample required');

   const r=await c.query(
    `INSERT INTO dev_kyc(customer_id,fixture)
     VALUES($1,$2)
     ON CONFLICT DO NOTHING RETURNING id`,
    [user.id,b.fixture]
   );

   if(!r.rowCount)
    throw new ApiError(409,'Sample already under review');

   await audit('gm260.sample.kyc.submit',r.rows[0].id);

   return {status:201,data:{
    id:r.rows[0].id,
    sampleOnly:true,
    identityVerified:false
   }};
  }

  throw new ApiError(404,'Sample route unavailable');
 }

 const invitations=new Map<string,string>();
 if(method==='GET' && path==='/v1/dev/payment-accounts' && await gm240Gate(c)){
   if(!user)throw new ApiError(401,'Sign in required');
   if(user.role!=='customer')throw new ApiError(403,'Customer required');
   await gm240Customer(c,user.id);
   return {data:(await c.query("SELECT a.id,a.payment_method_id,a.label,a.test_reference,a.sample_qr_enabled,regexp_replace(a.sample_account_number,'^TEST-','GM-') AS sample_account_number FROM staging_payment_accounts a JOIN payment_methods m ON m.id=a.payment_method_id WHERE a.enabled=true AND m.staging_enabled=true AND m.enabled=false ORDER BY a.label")).rows};
 }
 if(pilot){
  // Fail closed if a deployment inadvertently enables other development or payment features.
  if(process.env.DEVELOPMENT_EDITION_ENABLED==='true'||process.env.SYNTHETIC_REQUESTS_ENABLED==='true')
   throw new ApiError(503,'Pilot configuration unavailable');
  if(!isolatedPilot)throw new ApiError(503,'Development edition disabled');
  const identity=(await c.query('SELECT current_database() AS db,current_user AS role')).rows[0];
  if(identity?.db!=='gm204_staging'||identity?.role!=='gm_app')
   throw new ApiError(503,'Pilot database unavailable');
  const configured=process.env.GM204_PILOT_INVITATIONS_JSON;
  const additional=process.env.GM204_PILOT_ADDITIONAL_INVITATIONS_JSON;
  // Append new invitations without reading, replacing or disclosing existing enrollment secrets.
  // Malformed configuration or duplicate identities fail closed; neither list can override the other.
  let entries: unknown[];
  try {
   const legacyMobile=process.env.GM204_PILOT_MOBILE;
   const legacyHash=process.env.GM204_ENROLLMENT_PASSWORD_SHA256;
   const original: unknown=configured===undefined
    ? (legacyMobile===undefined&&legacyHash===undefined?[]:[[legacyMobile,legacyHash]])
    : JSON.parse(configured);
   const extra: unknown=additional===undefined?[]:JSON.parse(additional);
   if(!Array.isArray(original)||!Array.isArray(extra)||
      (configured!==undefined&&original.length===0)||
      (additional!==undefined&&extra.length===0))
    throw Error('Invalid invitation list');
   entries=[...original,...extra];
  }catch{throw new ApiError(503,'Pilot configuration unavailable');}
  const hashes=new Set<string>();
  if(!Array.isArray(entries)||entries.length<1||entries.length>100)throw new ApiError(503,'Pilot configuration unavailable');
  for(const entry of entries){
   if(!Array.isArray(entry)||entry.length!==2||typeof entry[0]!=='string'||typeof entry[1]!=='string'||
      !/^\+9715[024568][0-9]{7}$/.test(entry[0])||!/^[0-9a-f]{64}$/.test(entry[1])||
      invitations.has(entry[0])||hashes.has(entry[1]))
    throw new ApiError(503,'Pilot configuration unavailable');
   invitations.set(entry[0],entry[1]);hashes.add(entry[1]);
  }
 }else if(process.env.DEVELOPMENT_EDITION_ENABLED!=='true')throw new ApiError(503,'Development edition disabled');
 const control=(await c.query('SELECT * FROM development_control WHERE id=true')).rows[0];
 if(path.startsWith('/v1/admin/')&&user?.role!=='admin')throw new ApiError(403,'Admin required');
 async function approved204(id:string):Promise<boolean>{
  if(process.env.GM204_ADMIN_REGISTRATION_ENABLED!=='true' ||
     process.env.GM204_PILOT_AUTH_ENABLED!=='true' ||
     process.env.DEVELOPMENT_EDITION_ENABLED!=='false' ||
     process.env.SYNTHETIC_REQUESTS_ENABLED!=='false')
    return false;

  const r=await c.query(
    `SELECT EXISTS(
      SELECT 1 FROM customers u
      JOIN gm204_registration_applications a
      ON a.mobile=u.uae_mobile
      WHERE u.id=$1
      AND u.role='customer'
      AND u.status='active'
      AND a.status='approved'
      AND u.email=(substring(u.uae_mobile from 2)
      || '@gm204-pending.invalid')
    ) AS approved`,[id]);

  return r.rows[0]?.approved===true;
 }

 async function preview260(id:string):Promise<boolean>{
  if(process.env.GM260_AUTO_PREVIEW_REGISTRATION!=='true' ||
     process.env.GM204_ADMIN_REGISTRATION_ENABLED!=='true' ||
     process.env.GM204_PILOT_AUTH_ENABLED!=='true' ||
     process.env.DEVELOPMENT_EDITION_ENABLED!=='false' ||
     process.env.SYNTHETIC_REQUESTS_ENABLED!=='false')
   return false;

  const ident=(await c.query(
   'SELECT current_database() AS db,current_user AS role'
  )).rows[0];

  if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app')
   return false;

  const r=await c.query(
   `SELECT EXISTS(
     SELECT 1 FROM customers
     WHERE id=$1
     AND role='customer'
     AND status='active'
     AND email=(substring(uae_mobile from 2)
       || '@gm260-preview.invalid')
   ) AS allowed`,[id]);

  return r.rows[0]?.allowed===true;
 }
 if(pilotLogos){
  if(!user)throw new ApiError(401,'Sign in required');
  if(user.role!=='customer')throw new ApiError(403,'Invited sample customer required');
  const profile=(await c.query("SELECT id,name,uae_mobile FROM customers WHERE id=$1 AND role='customer' AND status='active' AND email LIKE '%.invalid'",[user.id])).rows[0];
  if(!profile||(!invitations.has(profile.uae_mobile)
      && !await approved204(user.id)
      && !await preview260(user.id)))throw new ApiError(403,'Invited sample customer required');
  const rows=await c.query("SELECT category,catalog_key,mime_type,enabled,updated_at,encode(image_data,'base64') AS image FROM catalog_logos WHERE enabled=true AND category IN ('uae','bd') AND mime_type IN ('image/png','image/jpeg','image/webp') AND octet_length(image_data) BETWEEN 1 AND 1048576 ORDER BY category,catalog_key LIMIT 20");
  return {data:rows.rows};
 }
 if(pilotDashboard){
  if(!user)throw new ApiError(401,'Sign in required');
  if(user.role!=='customer')throw new ApiError(403,'Invited sample customer required');
  const profile=(await c.query("SELECT id,name,uae_mobile FROM customers WHERE id=$1 AND role='customer' AND status='active' AND email LIKE '%.invalid'",[user.id])).rows[0];
  if(!profile||(!invitations.has(profile.uae_mobile)
      && !await approved204(user.id)
      && !await preview260(user.id)))throw new ApiError(403,'Invited sample customer required');
  const kyc=(await c.query('SELECT id,fixture,status,updated_at FROM dev_kyc WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 1',[user.id])).rows[0]??null;
  const addMoney=process.env.GM204_STAGING_ADD_MONEY_ENABLED==='true' && (await approved204(user.id) || await preview260(user.id)) && await gm240Gate(c);
  const previewBalance=addMoney && control.balance_enabled===true ? (await c.query('SELECT coalesce(sum(delta_minor),0)::text AS minor FROM dev_balance_events WHERE customer_id=$1',[user.id])).rows[0].minor : null;
  return {data:{development:true,synthetic:true,name:profile.name,uae_mobile:profile.uae_mobile,control:{maintenance:control.maintenance,otp_enabled:false,kyc_enabled:false,balance_enabled:addMoney && control.balance_enabled===true,notice:'Private sample preview. Payments and verification disabled.'},developmentBalanceMinor:previewBalance,unit:'DEV AED',spendable:false,kyc,identityVerified:false,phoneVerified:false}};
 }
 if(path.startsWith('/v1/dev/auth/')){
  if(control.maintenance||(!control.otp_enabled&&['/v1/dev/auth/start','/v1/dev/auth/verify'].includes(path)))throw new ApiError(503,'Synthetic authentication disabled');
  const b=await body();
  if(method==='POST'&&path==='/v1/dev/auth/register'){
   if(!control.kyc_enabled||(!isolatedPilot&&(process.env.NODE_ENV!=='development'||process.env.SYNTHETIC_REQUESTS_ENABLED!=='true')))throw new ApiError(503,'Sample registration unavailable');
   let mobile=text(b.mobile,9,13);if(/^05[024568][0-9]{7}$/.test(mobile))mobile='+971'+mobile.slice(1);
   if(!/^\+9715[024568][0-9]{7}$/.test(mobile))throw new ApiError(400,'Valid UAE mobile required');
   const pass=password(b.password);if(pass!==b.confirmPassword)throw new ApiError(400,'Passwords do not match');
   const invitedHash=invitations.get(mobile);
   if(isolatedPilot&&(!invitedHash||pass.length<24||
      !timingSafeEqual(Buffer.from(digest(pass),'hex'),Buffer.from(invitedHash,'hex'))))
    throw new ApiError(403,'Pilot enrollment not authorized');
   if(!['SAMPLE-UAE-ID','SAMPLE-PASSPORT'].includes(String(b.fixture))||b.sampleOnly!==true)throw new ApiError(400,'Built-in sample required');
   const mail=b.email===undefined||b.email===''?mobile.slice(1)+'@uae.invalid':email(b.email);
   if(!mail.endsWith('.invalid'))throw new ApiError(400,'Use a synthetic email ending in .invalid');
   const hash=await hashPassword(pass);
   const row=(await c.query('INSERT INTO customers(email,password_hash,name,uae_mobile) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',[mail,hash,text(b.name),mobile])).rows[0];
   if(!row)throw new ApiError(409,'Sample account already exists');
   await c.query('INSERT INTO dev_kyc(customer_id,fixture) VALUES($1,$2)',[row.id,b.fixture]);
   await audit('dev.registration.sample',row.id);return {status:201,data:{ok:true,synthetic:true,phoneVerified:false,identityVerified:false}};
  }
  if(method==='POST'&&path==='/v1/dev/auth/start'){
   let mobile=text(b.mobile,9,13);if(/^05[024568][0-9]{7}$/.test(mobile))mobile='+971'+mobile.slice(1);
   if(!/^\+9715[024568][0-9]{7}$/.test(mobile))throw new ApiError(400,'Valid UAE mobile required');
   const code=String(randomInt(100000,1000000));const hash=await hashPassword(password(b.password));
   const id=(await c.query("INSERT INTO dev_enrollments(mobile,name,password_hash,code_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '5 minutes') RETURNING id",[mobile,text(b.name),hash,digest(code)])).rows[0].id;
   await audit('dev.otp.created',id);return {status:201,data:{id,syntheticCode:code,expiresIn:300,synthetic:true,smsSent:false}};
  }
  if(method==='POST'&&path==='/v1/dev/auth/verify'){
   const id=uuid(b.id);const row=(await c.query('SELECT * FROM dev_enrollments WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(!row||row.consumed||row.attempts>=5||new Date(row.expires_at).getTime()<=Date.now())throw new ApiError(400,'Challenge unavailable');
   if(digest(text(b.code,6,6))!==row.code_hash){await c.query('UPDATE dev_enrollments SET attempts=attempts+1 WHERE id=$1',[id]);return {status:400,data:{error:'Invalid synthetic code'}};}
   await c.query('UPDATE dev_enrollments SET consumed=true WHERE id=$1',[id]);
   await c.query("INSERT INTO customers(email,password_hash,name,uae_mobile) VALUES($1,$2,$3,$4) ON CONFLICT(uae_mobile) DO NOTHING",[row.mobile.slice(1)+'@uae.invalid',row.password_hash,row.name,row.mobile]);
   await audit('dev.mobile.verified',id);return {data:{ok:true,synthetic:true,identityVerified:false}};
  }
  if(method==='POST'&&path==='/v1/dev/auth/login'){
   let mobile=text(b.mobile,9,13);if(mobile.startsWith('05'))mobile='+971'+mobile.slice(1);
   if(isolatedPilot&&!invitations.has(mobile))throw new ApiError(401,'Invalid credentials');
   const row=(await c.query("SELECT id,password_hash FROM customers WHERE uae_mobile=$1 AND status='active' AND ($2::boolean=false OR (role='customer' AND email LIKE '%.invalid'))",[mobile,isolatedPilot])).rows[0];
   if(!row||!await verifyPassword(password(b.password),row.password_hash))throw new ApiError(401,'Invalid credentials');
   const bearer=token();await c.query("INSERT INTO sessions(token_hash,customer_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[digest(bearer),row.id]);await audit('dev.mobile.login',row.id);return {data:{token:bearer,synthetic:true}};
  }
  throw new ApiError(404,'Not found');
 }
 if(!user)throw new ApiError(401,'Sign in required');
 if(control.maintenance&&user.role!=='admin'&&method!=='GET')throw new ApiError(503,'Development maintenance');
 if(method==='GET'&&path==='/v1/dev/payment-accounts')return {data:(await c.query('SELECT a.id,a.payment_method_id,a.label,a.test_reference,a.sample_qr_enabled,regexp_replace(a.sample_account_number,\'^TEST-\',\'GM-\') AS sample_account_number FROM staging_payment_accounts a JOIN payment_methods m ON m.id=a.payment_method_id WHERE a.enabled=true AND m.staging_enabled=true ORDER BY a.label')).rows};
 if(method==='GET'&&path==='/v1/dev/account'){
  const balance=(await c.query('SELECT count(*)::int AS count,coalesce(sum(delta_minor),0)::text AS minor FROM dev_balance_events WHERE customer_id=$1',[user.id])).rows[0];
  const kyc=(await c.query('SELECT id,fixture,status,updated_at FROM dev_kyc WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 1',[user.id])).rows;
  return {data:{development:true,control,developmentBalanceMinor:control.balance_enabled?balance.minor:null,unit:'DEV AED',spendable:false,kyc:kyc[0]??null,identityVerified:false}};
 }
 if(path==='/v1/dev/kyc'&&method==='POST'){
  if(!control.kyc_enabled)throw new ApiError(503,'Sample KYC disabled');const b=await body();if(Object.keys(b).some(k=>k!=='fixture')||!['SAMPLE-UAE-ID','SAMPLE-PASSPORT'].includes(String(b.fixture)))throw new ApiError(400,'Only built-in sample fixtures accepted');
  const id=(await c.query('INSERT INTO dev_kyc(customer_id,fixture) VALUES($1,$2) RETURNING id',[user.id,b.fixture])).rows[0].id;await audit('dev.kyc.sample',id);return {status:201,data:{id,synthetic:true,identityVerified:false}};
 }
 if(path==='/v1/admin/dev/kyc'){
  if(method==='GET')return {data:(await c.query('SELECT k.*,c.name,c.uae_mobile,c.email FROM dev_kyc k JOIN customers c ON c.id=k.customer_id ORDER BY k.created_at DESC LIMIT 100')).rows};
  if(method==='PATCH'){const b=await body();if(!['sample_verified','sample_rejected'].includes(String(b.status)))throw new ApiError(400,'Sample status required');const rows=(await c.query('UPDATE dev_kyc SET status=$1,reviewed_by=$2,updated_at=now() WHERE id=$3 AND status=$4 RETURNING id',[b.status,user.id,uuid(b.id),'sample_under_review'])).rows;if(!rows.length)throw new ApiError(409,'Refresh sample state');await audit('dev.kyc.review',rows[0].id);return {data:{ok:true,identityVerified:false}};}
 }
 if(path==='/v1/admin/dev/balances'){
  if(method==='GET')return {data:(await c.query('SELECT c.id,c.name,c.uae_mobile,coalesce(sum(e.delta_minor),0)::text AS development_minor FROM customers c LEFT JOIN dev_balance_events e ON e.customer_id=c.id GROUP BY c.id ORDER BY c.name LIMIT 100')).rows};
  if(method==='POST'){if(!control.balance_enabled)throw new ApiError(503,'Development balance disabled');const b=await body();const id=uuid(b.customer_id),key=uuid(b.idempotency_key);const delta=Number(b.delta_minor);if(!Number.isSafeInteger(delta)||!delta||Math.abs(delta)>10000000)throw new ApiError(400,'Integer development units required');const reason=text(b.reason,8,125);if(!/^TEST-.{3,120}$/.test(reason))throw new ApiError(400,'TEST reason required');
   if(!(await c.query('SELECT id FROM customers WHERE id=$1 FOR UPDATE',[id])).rowCount)throw new ApiError(404,'Customer not found');
   const old=(await c.query('SELECT * FROM dev_balance_events WHERE idempotency_key=$1',[key])).rows[0];if(old){if(old.customer_id!==id||Number(old.delta_minor)!==delta||old.reason!==reason)throw new ApiError(409,'Key reused with changed payload');return {data:{ok:true,replayed:true,spendable:false}};}
   const balance=BigInt((await c.query('SELECT coalesce(sum(delta_minor),0)::text AS n FROM dev_balance_events WHERE customer_id=$1',[id])).rows[0].n);if(balance+BigInt(delta)<0n)throw new ApiError(409,'Development balance cannot be negative');
   await c.query('INSERT INTO dev_balance_events(customer_id,actor_id,delta_minor,reason,idempotency_key) VALUES($1,$2,$3,$4,$5)',[id,user.id,delta,reason,key]);await audit('dev.balance.adjust',id);return {data:{ok:true,spendable:false}};
  }
 }
 if(path==='/v1/admin/dev/control'){
  if(method==='GET')return {data:[control]};
  if(method==='PATCH'){const b=await body();if(Object.keys(b).sort().join(',')!==['balance_enabled','kyc_enabled','maintenance','notice','otp_enabled'].sort().join(','))throw new ApiError(400,'Complete control record required');for(const k of ['otp_enabled','kyc_enabled','balance_enabled','maintenance'])if(typeof b[k]!=='boolean')throw new ApiError(400,'Boolean required');await c.query('UPDATE development_control SET otp_enabled=$1,kyc_enabled=$2,balance_enabled=$3,maintenance=$4,notice=$5,updated_at=now() WHERE id=true',[b.otp_enabled,b.kyc_enabled,b.balance_enabled,b.maintenance,text(b.notice,1,500)]);await audit('dev.control.update');return {data:{ok:true}};}
 }
 if(path==='/v1/admin/dev/limits'){
  if(method==='GET')return {data:(await c.query('SELECT service,min_aed,max_aed,enabled FROM service_limits ORDER BY service')).rows};
  if(method==='PUT'){const b=await body();if(!['send_money','add_money'].includes(String(b.service))||!/^\d{1,6}(\.\d{1,2})?$/.test(String(b.min_aed))||!/^\d{1,6}(\.\d{1,2})?$/.test(String(b.max_aed))||Number(b.min_aed)<=0||Number(b.max_aed)>100000||Number(b.max_aed)<Number(b.min_aed)||typeof b.enabled!=='boolean')throw new ApiError(400,'Invalid limit');await c.query('INSERT INTO service_limits(service,min_aed,max_aed,enabled,updated_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(service) DO UPDATE SET min_aed=$2,max_aed=$3,enabled=$4,updated_by=$5,updated_at=now()',[b.service,b.min_aed,b.max_aed,b.enabled,user.id]);await audit('dev.limits.update',String(b.service));return {data:{ok:true}};}
 }
 throw new ApiError(404,'Not found');
}
