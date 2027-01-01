import {epsControls} from './eps-controls.ts';
import {createEpsSandboxTopUp,epsSandboxSettings,readOpenEpsSandboxTopUp,verifyEpsSandboxTopUp} from './eps-sandbox/top-ups.ts';
import {transactionInbox} from './transaction-inbox.ts';
import {rewardsPreview} from './rewards-preview.ts';
import {publicPreviewText} from './firebase/public-preview-text.ts';
import {readInbox,markInboxRead} from './customer-inbox.ts';
import {sendTestPush} from './firebase/sender.ts';
import {loadFirebaseConfig} from './firebase/config.ts';
import {startCommunityReportScheduler} from './community/report-scheduler.ts';
import {community} from './community/community.ts';
import { fileTypeFromBuffer } from 'file-type';
import {readFile as readSampleReceipt} from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import pg from 'pg';
import {development16} from './development16.ts';
import {
 listReplies,
 saveReply,
 disableReply
} from './support-chat/replies.ts';

import {
 createConversation,
 listConversations,
 listMessages,
 sendMessage
} from './support-chat/live-chat.ts';

import {
 getSupportSettings,
 updateSupportSettings
} from './support-chat/settings.ts';

import {gatewayReadiness} from './gateway-readiness.ts';
import {readSupportTeam} from './support-team.ts';
import {gm240Gate,gm240Customer,sampleReviewCustomer} from './gm240-add-money.ts';
import {testDepositReviewAllowed,testSendReviewAllowed} from './test-deposit-review.ts';
import {adminTestSandbox,SandboxError} from './admin-test-sandbox.ts';
import {readAdminRecords,normalizeRecordQuery,recordScope} from './admin-record-search.ts';
import {registration204, unifiedRegistrationPath204, stagingRegistrationAllowed} from './registration204.ts';
import { premium15 } from './premium15.ts';
import { logoManagement } from './logo-management.ts';
import { ApiError, text, uuid, email, password, hashPassword, verifyPassword, token, digest, beneficiary, financialPosting, Limiter } from './security.ts';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL, max:10, connectionTimeoutMillis:5000});
pool.on('error', () => console.error(JSON.stringify({event:'database.connection.failed'})));
const limiter = new Limiter(), authLimiter = new Limiter(
process.env.LOCAL_LOGIN_TESTING === 'true' &&
process.env.DEVELOPMENT_EDITION_ENABLED === 'true' &&
process.env.NODE_ENV !== 'production' ? 10000 : 10,
15*60000);
const stagingLimits204 =
  process.env.RENDER_SERVICE_NAME === 'global-money-uae-staging-204' &&
  stagingRegistrationAllowed();

const pushTestLimiter = new Limiter(1, 60000);
const mobileLoginLimiter = new Limiter(60, 15*60000);
const mobileRegisterLimiter = new Limiter(60, 15*60000);
const emailAuthLimiter = new Limiter(60, 15*60000);
const emailAccountLimiter = new Limiter(10, 15*60000);

function allowAuth204(path:string, peer:string) {
  if (!stagingLimits204) return authLimiter.allow(peer);
  if (path === '/v1/auth/mobile/login')
    return mobileLoginLimiter.allow(peer);
  if (path === '/v1/auth/mobile/register')
    return mobileRegisterLimiter.allow(peer);
  if (path === '/v1/auth/login')
    return emailAuthLimiter.allow(peer);
  return authLimiter.allow(peer);
}

const dummyHash = await hashPassword(token());
async function body(req: IncomingMessage, maxBytes = 16384): Promise<Record<string,unknown>> {
 if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new ApiError(415,'JSON required');
 req.setEncoding('utf8');
 let value = ''; for await (const chunk of req) { value += chunk; if (Buffer.byteLength(value)>maxBytes) throw new ApiError(413,'Request too large'); }
 try { const parsed: unknown = JSON.parse(value); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error(); return parsed as Record<string,unknown>; }
 catch { throw new ApiError(400,'Invalid JSON'); }
}
function send(res: ServerResponse, status:number, data:unknown) { if(status===429){
 res.setHeader('Retry-After','900');
 console.warn(JSON.stringify({
  event:'rate_limit.rejected'
 }));
 }
 res.writeHead(status, {'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'",'Strict-Transport-Security':'max-age=31536000'}); res.end(JSON.stringify(data)); }
const unavailable = /^\/v1\/(add-money|botim-money|payments|payouts|transfers|remittances|wallet\/credit|wallet\/debit|kyc\/documents)(\/|$)/;
const server = createServer(async (req,res) => {
 let actor: string | null = null;
 const c = await pool.connect().catch((e) => {
 console.error('DB CONNECTION ERROR:', e.code || 'UNKNOWN');
 return null;
});
 if (!c) {send(res,503,{error:'Service unavailable'}); return;}
 try {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  const method = req.method;
  if (!limiter.allow(req.socket.remoteAddress ?? 'unknown')) throw new ApiError(429,'Too many requests');
  if (method==='GET' && path==='/health') {send(res,200,{status:'ok'}); return;}
  if (method==='GET' && path==='/eps-sandbox/return') {
    res.writeHead(200, {'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end('EPS Sandbox checkout. Return to GLOBAL MONEY UAE to check your payment.');
    return;
  }
  if (unavailable.test(path)) financialPosting();
  await c.query('BEGIN');
  const audit = async(action:string,target:string|null=null) => {await c.query('INSERT INTO audit_logs(actor_id,action,target) VALUES($1,$2,$3)',[actor,action,target]);};
  let result: unknown; let status=200;
  const mobilePath204=unifiedRegistrationPath204(path);
  if(method==='POST'&&['/v1/auth/mobile/register','/v1/auth/mobile/login'].includes(mobilePath204)){if(!allowAuth204(mobilePath204,req.socket.remoteAddress??'unknown'))throw new ApiError(429,'Too many attempts');const r=await registration204({c,path:mobilePath204,method,legacy:path!==mobilePath204,body:()=>body(req,
    path==='/v1/auth/mobile/register' &&
    process.env.GM260_PREVIEW_UPLOAD_ENABLED==='true'
    ? (
      process.env.GM264_GALLERY_UPLOAD_ENABLED==='true'
      ? 14000000 : 65536
    ) : 16384),audit});result=r.data;status=r.status;}
  else if(path.startsWith('/v1/dev/auth/')){if(!authLimiter.allow(req.socket.remoteAddress??'unknown'))throw new ApiError(429,'Too many attempts');const d=await development16({c,path,method,user:null,body:()=>body(req),audit});result=d?.data;status=d?.status??200;}
  else if (method==='POST' && ['/v1/auth/register','/v1/auth/login'].includes(path)) {
   if (!allowAuth204(path,req.socket.remoteAddress ?? 'unknown')) throw new ApiError(429,'Too many attempts');
   const b=await body(req); const mail=email(b.email); const pass=password(b.password);
   if(stagingLimits204 && path==='/v1/auth/login' &&
      !emailAccountLimiter.allow(digest(mail)))
     throw new ApiError(429,'Too many attempts');
   if(path.endsWith('register')) {
    if(process.env.GM204_PILOT_AUTH_ENABLED==='true')throw new ApiError(503,'Use invited sample registration');
    const hash=await hashPassword(pass);
    const inserted=await c.query('INSERT INTO customers(email,password_hash,name) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id',[mail,hash,text(b.name)]);
    if(inserted.rowCount) {actor=inserted.rows[0].id;await audit('account.register');}
    // Same response whether account exists; registration does not create a session.
    status=202;result={message:'If eligible, your account is ready. Please sign in.'};
   } else {
    const found=await c.query('SELECT * FROM customers WHERE email=$1',[mail]); const user=found.rows[0];
    const valid=await verifyPassword(pass,user?.password_hash ?? dummyHash);
    if (!valid || !user || user.status!=='active') throw new ApiError(401,'Invalid credentials');
    actor=user.id; const bearer=token();
    await c.query("INSERT INTO sessions(token_hash,customer_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[digest(bearer),actor]);
    await audit('session.login'); result={token:bearer,expiresIn:28800};
   }
  } else {
   const bearer=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
   if (!bearer) throw new ApiError(401,'Sign in required');
   const found=await c.query("SELECT c.id,c.email,c.name,c.role FROM sessions s JOIN customers c ON c.id=s.customer_id WHERE s.token_hash=$1 AND s.expires_at>now() AND c.status='active'",[digest(bearer)]);
   const user=found.rows[0];if(!user) throw new ApiError(401,'Session expired'); actor=user.id;
   if(path.startsWith('/v1/admin/') && user.role!=='admin') throw new ApiError(403,'Forbidden');
   const gm240Paths=['/v1/deposit-requests','/v1/deposit-requests/gallery','/v1/admin/deposit-requests','/v1/admin/test-deposit-review','/v1/admin/test-send-review','/v1/admin/test-deposit-reference','/v1/admin/test-send-reference','/v1/admin/test-sandbox','/v1/admin/record-search','/v1/admin/sample-receipt','/v1/staging-methods','/v1/send-money-requests','/v1/admin/send-money-requests'];
   const gm240=gm240Paths.includes(path) && await gm240Gate(c);
   if(gm240 && !path.startsWith('/v1/admin/')){
     if(user.role!=='customer')throw new ApiError(403,'Customer required');
     await gm240Customer(c,user.id);
   }
   const dev=await development16({c,path,method,user,body:()=>body(req),audit});
   if(process.env.DEVELOPMENT_EDITION_ENABLED==='true'&&user.role!=='admin'&&method!=='GET'&&path!=='/v1/auth/logout'&&(await c.query('SELECT maintenance FROM development_control WHERE id=true')).rows[0].maintenance)throw new ApiError(503,'Development maintenance');
   const logos=dev && path==='/v1/catalog-logos'
 ? undefined : await logoManagement({
 c,path,method,user,
 body:()=>body(req,1500000),audit
 });
 const premium=logos??dev??await premium15({c,path,method,user,body:()=>body(req),audit});
   const rewards=await rewardsPreview({
     c,path,method,user,body:()=>body(req),audit
   });
   const epsSandboxVerify=path.match(/^\/v1\/eps-sandbox\/top-ups\/([a-f0-9-]{36})\/verify$/);
   if(path==='/v1/eps-sandbox/top-ups' || epsSandboxVerify){
     if(method!=='POST' && (method!=='GET' || epsSandboxVerify))throw new ApiError(405,'Method not allowed');
     const sandbox=epsSandboxSettings();
     if(!sandbox || sandbox.customerId!==user.id || user.role!=='customer' || !await gm240Gate(c)){
       throw new ApiError(503,'Sandbox checkout unavailable');
     }
     await gm240Customer(c,user.id);
     const control=(await c.query(`SELECT e.master_enabled AND e.card_enabled AND
       (e.visa_enabled OR e.mastercard_enabled OR e.amex_enabled) AND d.balance_enabled AS enabled
       FROM eps_settings e CROSS JOIN development_control d WHERE e.id=true AND d.id=true FOR SHARE`)).rows[0];
     if(control?.enabled!==true)throw new ApiError(503,'Sandbox checkout unavailable');
     if(method==='GET')result=await readOpenEpsSandboxTopUp(c,sandbox);
     else if(epsSandboxVerify)result=await verifyEpsSandboxTopUp(c,sandbox,epsSandboxVerify[1],audit);
     else result=await createEpsSandboxTopUp(c,sandbox,await body(req));
   }else if(rewards!==undefined){
     result=rewards;
   }else if(path==='/v1/admin/eps-controls'){
     if(user.role!=='admin')
       throw new ApiError(403,'Admin required');

     if(method!=='GET' && method!=='PUT')
       throw new ApiError(405,'Method not allowed');

     if(method==='PUT'){
       const input=await body(req);
       const keys=[
         'master_enabled',
         'card_enabled',
         'visa_enabled',
         'mastercard_enabled',
         'amex_enabled'
       ] as const;

       if(!input || typeof input!=='object' ||
          Object.keys(input).length!==keys.length ||
          !keys.every(k=>typeof input[k]==='boolean'))
         throw new ApiError(400,'Invalid EPS configuration');

       await c.query(
         `UPDATE public.eps_settings SET
           master_enabled=$1,
           card_enabled=$2,
           visa_enabled=$3,
           mastercard_enabled=$4,
           amex_enabled=$5,
           updated_at=now(),
           updated_by=$6
          WHERE id=true`,
         [...keys.map(k=>input[k]),user.id]
       );

       await audit('eps.configuration.updated');
     }

     const settings=(await c.query(
       'SELECT * FROM public.eps_settings WHERE id=true'
     )).rows[0];

     if(!settings)
       throw new ApiError(503,'EPS configuration missing');

     result={
       settings,
       ...epsControls({
         EPS_ENABLED:String(settings.master_enabled),
         EPS_CARD_ENABLED:String(settings.card_enabled),
         EPS_VISA_ENABLED:String(settings.visa_enabled),
         EPS_MASTERCARD_ENABLED:String(settings.mastercard_enabled),
         EPS_AMEX_ENABLED:String(settings.amex_enabled)
       })
     };
   }else if(path==='/v1/admin/gateway-readiness'){
     if(user.role!=='admin')throw new ApiError(403,'Admin required');
     if(method!=='GET')throw new ApiError(405,'Method not allowed');
     result=gatewayReadiness();
   }else if(path==='/v1/admin/test-sandbox'){
     if(user.role!=='admin'||!gm240)throw new ApiError(503,'Isolated staging test sandbox unavailable');
     if(method!=='GET'&&method!=='POST')throw new ApiError(405,'Method not allowed');
     try{result=adminTestSandbox.run(user.id,method==='POST'?await body(req):undefined);}
     catch(error){if(error instanceof SandboxError)throw new ApiError(error.status,error.message);throw error;}
   }
   else if(['/v1/admin/registration-settings','/v1/admin/registration-applications'].includes(path)){const r=await registration204({c,path,method,user,body:()=>body(req),audit});result=r.data;status=r.status;}
   else if(premium){result=premium.data;status=premium.status??200;}
   else if(method==='POST' && path==='/v1/auth/logout') {await c.query('DELETE FROM sessions WHERE token_hash=$1',[digest(bearer)]);await audit('session.logout');result={ok:true};}

   else if([
     '/v1/support/team',
     '/v1/admin/support/team'
   ].includes(path)) {

     if(!stagingRegistrationAllowed() ||
        process.env.GM265_SUPPORT_TEAM_ENABLED!=='true')
       throw new ApiError(503,'Support team unavailable');

     const ident=(await c.query(
       'SELECT current_database() AS db,current_user AS role'
     )).rows[0];

     if(ident?.db!=='gm204_staging' ||
        ident?.role!=='gm_app')
       throw new ApiError(503,'Support database unavailable');

     if(path==='/v1/support/team') {

       if(user.role!=='customer')
         throw new ApiError(403,'Customer required');

       if(method!=='GET')
         throw new ApiError(405,'Method not allowed');

       result=await readSupportTeam(c,user,new URL(req.url??'/', 'http://localhost').searchParams.get('customer_id'));
     }else{

       if(user.role!=='admin')
         throw new ApiError(403,'Admin required');

       if(method==='GET'){

         result=await readSupportTeam(c,user,new URL(req.url??'/', 'http://localhost').searchParams.get('customer_id'));
       }else if(method==='PATCH'){

         const b=await body(req);
         const id=uuid(b.customer_id);

         const customer=(await c.query(
           "SELECT id FROM customers WHERE id=$1 AND role='customer'",
           [id]
         )).rows[0];

         if(!customer)
           throw new ApiError(404,'Customer not found');

         if(typeof b.active!=='boolean')
           throw new ApiError(400,'Active status required');

         if(b.kind==='officer'){

           if(![
             'administrator',
             'relationship_manager',
             'accounts_officer'
           ].includes(String(b.officer_role)))
             throw new ApiError(400,'Invalid officer role');

           const officerName=text(b.officer_name,1,100);

           const phone=b.whatsapp_number
             ?text(b.whatsapp_number,8,16):null;

           if(phone && !/^\+[1-9][0-9]{7,14}$/.test(phone))
             throw new ApiError(400,'Invalid international number');
           if(b.active && !phone)throw new ApiError(400,'Active officer requires a WhatsApp number');

           await c.query(
             `INSERT INTO customer_support_team
              (customer_id,officer_role,officer_name,
               whatsapp_number,active)
              VALUES($1,$2,$3,$4,$5)
              ON CONFLICT(customer_id,officer_role)
              DO UPDATE SET
                officer_name=EXCLUDED.officer_name,
                whatsapp_number=EXCLUDED.whatsapp_number,
                active=EXCLUDED.active,
                updated_at=now()`,
             [id,b.officer_role,officerName,phone,b.active]
           );

           await audit('support.team.update',id);

         }else if(b.kind==='group'){

           const url=b.invite_url
             ?text(b.invite_url,20,200):null;

           if(url && !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{10,100}$/.test(url))
             throw new ApiError(400,'Invalid WhatsApp invite');

           if(b.active && !url)
             throw new ApiError(400,'Invite link required');

           const welcome=typeof b.welcome_message==='string'
             ?b.welcome_message.trim():'';

           if(welcome.length>1000)
             throw new ApiError(400,'Welcome message too long');

           await c.query(
             `INSERT INTO customer_private_support_group
              (customer_id,invite_url,welcome_message,active)
              VALUES($1,$2,$3,$4)
              ON CONFLICT(customer_id)
              DO UPDATE SET
                invite_url=EXCLUDED.invite_url,
                welcome_message=EXCLUDED.welcome_message,
                active=EXCLUDED.active,
                updated_at=now()`,
             [id,url,welcome,b.active]
           );

           await audit('support.group.update',id);

         }else{
           throw new ApiError(400,'Invalid assignment type');
         }

         result={ok:true};

       }else{
         throw new ApiError(405,'Method not allowed');
       }
     }
   }
   else if(method==='GET' && path==='/v1/me') {
     result=(await c.query(
       `SELECT c.id,c.name,c.email,c.uae_mobile,
c.status,c.role,c.customer_care_name,
COALESCE(
 (SELECT k.status FROM dev_kyc k
  WHERE k.customer_id=c.id
  ORDER BY k.created_at DESC,k.id DESC LIMIT 1),
 'unverified'
) AS preview_kyc_status,
false AS identity_verified
FROM customers c WHERE c.id=$1`,
       [actor]
     )).rows[0];
   }
   else if(method==='PATCH' && path==='/v1/me') {const b=await body(req);await c.query('UPDATE customers SET name=$1 WHERE id=$2',[text(b.name),actor]);await audit('profile.update');result={ok:true};}
   else if(method==='POST' && path==='/v1/me/password') {
     const b=await body(req);
     const current=password(b.currentPassword);
     const next=password(b.newPassword);

     if(next!==b.confirmPassword)
       throw new ApiError(400,'Passwords do not match');

     if(current===next)
       throw new ApiError(400,'Choose a different password');

     const row=(await c.query(
       'SELECT password_hash FROM customers WHERE id=$1 FOR UPDATE',
       [actor]
     )).rows[0];

     if(!row || !await verifyPassword(current,row.password_hash))
       throw new ApiError(400,'Current password is incorrect');

     const hash=await hashPassword(next);

     await c.query(
       'UPDATE customers SET password_hash=$1 WHERE id=$2',
       [hash,actor]
     );

     await c.query(
       'DELETE FROM sessions WHERE customer_id=$1',
       [actor]
     );

     await audit('profile.password.changed');
     result={ok:true,signInRequired:true};
   }
   else if(method==='GET' && path==='/v1/wallet') result={balance:null,currency:'AED',postingEnabled:false};
   else if(method==='GET' && path==='/v1/rates') result={pair:'AED/BDT',value:null,available:false};
   else if(method==='GET' && path==='/v1/kyc') result={status:'unavailable',documentsAccepted:false};
   else if(method==='GET' && path==='/v1/transactions') result=(await c.query('SELECT id,status,created_at FROM transactions WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 100',[actor])).rows;
   else if(method==='GET' && path==='/v1/beneficiaries') result=(await c.query('SELECT id,name,provider,account,bank FROM beneficiaries WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 100',[actor])).rows;
   else if(method==='POST' && path==='/v1/beneficiaries') {const b=beneficiary(await body(req));result=(await c.query('INSERT INTO beneficiaries(customer_id,name,provider,account,bank) VALUES($1,$2,$3,$4,$5) RETURNING id',[actor,b.name,b.provider,b.account,b.bank])).rows[0];await audit('beneficiary.create',(result as {id:string}).id);status=201;}
   else if(method==='DELETE' && /^\/v1\/beneficiaries\/[0-9a-f-]{36}$/.test(path)) {await c.query('DELETE FROM beneficiaries WHERE id=$1 AND customer_id=$2',[uuid(path.split('/').pop()),actor]);await audit('beneficiary.delete');result={ok:true};}
   else if(
 ['/v1/support/config',
  '/v1/admin/support/config'].includes(path)
){
 if(!stagingRegistrationAllowed() ||
    process.env.GM260_SUPPORT_CHAT_ENABLED!=='true')
  throw new ApiError(503,'Support chat unavailable');

 const ident=(await c.query(
  'SELECT current_database() AS db,current_user AS role'
 )).rows[0];

 if(ident?.db!=='gm204_staging' ||
    ident?.role!=='gm_app')
  throw new ApiError(503,'Support database unavailable');

 if(path==='/v1/admin/support/config'){
  if(user.role!=='admin')
   throw new ApiError(403,'Admin required');

  if(method==='GET'){
   result=await getSupportSettings(c);
  }else if(method==='PATCH'){
   result=await updateSupportSettings(c,await body(req));
   await audit('admin.support.config.update');
  }else{
   throw new ApiError(405,'Method not allowed');
  }
 }else{
  if(method!=='GET')
   throw new ApiError(405,'Method not allowed');

  if(user.role!=='customer')
   throw new ApiError(403,'Customer required');

  const cfg=await getSupportSettings(c);

  result={
   chatbot_enabled:cfg.chatbot_enabled,
   live_chat_enabled:cfg.live_chat_enabled,
   whatsapp_enabled:cfg.whatsapp_enabled,
   hotline_enabled:cfg.hotline_enabled,
   group_enabled:cfg.group_enabled,
   whatsapp_number:cfg.whatsapp_enabled
    ?cfg.whatsapp_number:null,
   hotline_number:cfg.hotline_enabled
    ?cfg.hotline_number:null,
   group_url:cfg.group_enabled
    ?cfg.group_url:null,
   welcome_message:cfg.welcome_message
  };
 }
}
else if(path==='/v1/push/status'){
 if(user.role!=='customer')throw new ApiError(403,'Customer required');
 if(method!=='GET')throw new ApiError(405,'Method not allowed');
 if(!stagingRegistrationAllowed() || process.env.GM264_PUSH_REGISTRATION_ENABLED!=='true')throw new ApiError(503,'Push registration unavailable');
 const ident=(await c.query('SELECT current_database() AS db,current_user AS role')).rows[0];
 if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app')throw new ApiError(503,'Push database unavailable');
 const consent=(await c.query("SELECT opted_in FROM notification_consent WHERE customer_id=$1 AND channel='push'",[actor])).rows[0];
 result={opted_in:consent?.opted_in===true,delivery_enabled:false};
}

else if(path==='/v1/admin/push/test'){
 if(method!=='POST')
  throw new ApiError(405,'Method not allowed');

 if(user.role!=='admin')
  throw new ApiError(403,'Admin required');

 if(!stagingRegistrationAllowed() ||
    process.env.GM264_PUSH_ENABLED!=='true' ||
    process.env.GM264_PUSH_REGISTRATION_ENABLED!=='true')
  throw new ApiError(503,'Test push disabled');

 const ident=(await c.query(
  'SELECT current_database() AS db,current_user AS role'
 )).rows[0];

 if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app')
  throw new ApiError(503,'Push database unavailable');

 const b=await body(req);
 if(b.confirmTest!==true)
  throw new ApiError(400,'Test confirmation required');

 const target=uuid(process.env.GM264_PUSH_TEST_CUSTOMER_ID);
 let publicText:string|undefined;
 if(b.inbox_id!==undefined){
  if(process.env.GM265_CUSTOM_TEST_PUSH_ENABLED!=='true' || process.env.GM264_CUSTOMER_INBOX_ENABLED!=='true')throw new ApiError(503,'Custom test push disabled');
  if(b.confirmPublicText!==true || uuid(b.customer_id)!==target)throw new ApiError(403,'Designated test customer and public-text confirmation required');
  const row=(await c.query('SELECT message FROM customer_announcements WHERE id=$1 AND customer_id=$2',[uuid(b.inbox_id),target])).rows[0];
  const value=publicPreviewText(row?.message);
  if(value===null)throw new ApiError(400,'Use short generic text without numbers, links or private data');
  publicText=value;
 }

 await c.query(
  'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
  [target]
 );

 const devices=(await c.query(
  `SELECT d.token FROM push_devices d
   JOIN sessions s ON s.token_hash=d.session_hash
    AND s.customer_id=d.customer_id
   JOIN customers u ON u.id=d.customer_id
   JOIN notification_consent n ON n.customer_id=d.customer_id
    AND n.channel='push' AND n.opted_in=true
   WHERE d.customer_id=$1
    AND s.expires_at>now()
    AND u.status='active' AND u.role='customer'
   LIMIT 2`,[target]
 )).rows;

 if(devices.length!==1)
  throw new ApiError(409,'Exactly one eligible test device required');

 if(!pushTestLimiter.allow('test-push'))
  throw new ApiError(429,'Test push rate limited');

 try {
  await sendTestPush(devices[0].token,process.env,fetch,publicText);
  await audit(publicText===undefined?'push.test.accepted':'push.inbox_test.accepted',target);
  result={status:'accepted_by_fcm',deviceDeliveryVerified:false};
 } catch {
  await audit('push.test.unconfirmed',target);
  status=502;
  result={status:'unconfirmed'};
 }
}

else if(path==='/v1/admin/push/status'){
 if(method!=='GET')throw new ApiError(405,'Method not allowed');
 if(!stagingRegistrationAllowed())throw new ApiError(503,'Push unavailable');
 const ident=(await c.query('SELECT current_database() AS db,current_user AS role')).rows[0];
 if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app')throw new ApiError(503,'Push database unavailable');
 const counts=(await c.query("SELECT count(*)::int AS eligible_devices FROM push_devices d JOIN sessions s ON s.token_hash=d.session_hash AND s.customer_id=d.customer_id JOIN customers u ON u.id=d.customer_id JOIN notification_consent n ON n.customer_id=d.customer_id AND n.channel='push' AND n.opted_in=true WHERE s.expires_at>now() AND u.status='active' AND u.role='customer'")).rows[0];
 const configured = await loadFirebaseConfig().then(value => value !== null).catch(() => false);
 const registrationEnabled = process.env.GM264_PUSH_REGISTRATION_ENABLED==='true';
 result={eligible_devices:counts.eligible_devices,registration_enabled:registrationEnabled,delivery_enabled:false,test_push_configured:configured && registrationEnabled,device_delivery_verified:false};
}
else if(path==='/v1/push/device'){
 if(user.role!=='customer')throw new ApiError(403,'Customer required');
 if(!stagingRegistrationAllowed() || (method==='POST' && process.env.GM264_PUSH_REGISTRATION_ENABLED!=='true'))throw new ApiError(503,'Push registration unavailable');
 const ident=(await c.query('SELECT current_database() AS db,current_user AS role')).rows[0];
 if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app')throw new ApiError(503,'Push database unavailable');
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[actor]);
 if(method==='POST'){
  const b=await body(req);
  if(b.opted_in!==true||typeof b.token!=='string'||b.token.length<20||b.token.length>4096||/\s/.test(b.token))throw new ApiError(400,'Explicit consent and valid token required');
  await c.query("DELETE FROM push_devices d WHERE d.customer_id=$1 AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.token_hash=d.session_hash AND s.customer_id=d.customer_id AND s.expires_at>now())",[actor]);
  const count=(await c.query("SELECT count(*)::int AS n FROM push_devices WHERE customer_id=$1 AND token<>$2",[actor,b.token])).rows[0];
  if(count.n>=5)throw new ApiError(409,'Device limit reached');
  const device=await c.query("INSERT INTO push_devices(customer_id,token,session_hash) VALUES($1,$2,$3) ON CONFLICT(token) DO UPDATE SET session_hash=EXCLUDED.session_hash,updated_at=now() WHERE push_devices.customer_id=EXCLUDED.customer_id RETURNING id",[actor,b.token,digest(bearer)]);
  if(!device.rowCount)throw new ApiError(409,'Device already registered');
  await c.query("INSERT INTO notification_consent(customer_id,channel,opted_in) VALUES($1,'push',true) ON CONFLICT(customer_id,channel) DO UPDATE SET opted_in=true,updated_at=now()",[actor]);
  await audit('push.device.register');result={ok:true};status=201;
 }else if(method==='DELETE'){
  await c.query("DELETE FROM push_devices WHERE customer_id=$1",[actor]);
  await c.query("UPDATE notification_consent SET opted_in=false,updated_at=now() WHERE customer_id=$1 AND channel='push'",[actor]);
  await audit('push.consent.revoke');result={ok:true};
 }else throw new ApiError(405,'Method not allowed');
}
else if(['/v1/notifications/inbox','/v1/notifications/read','/v1/admin/announcements'].includes(path)){
 if(!stagingRegistrationAllowed() || process.env.GM264_CUSTOMER_INBOX_ENABLED!=='true')
   throw new ApiError(503,'Inbox unavailable');
 const ident=(await c.query('SELECT current_database() AS db,current_user AS role')).rows[0];
 if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app')throw new ApiError(503,'Database unavailable');
 if(path==='/v1/admin/announcements'){
   if(user.role!=='admin')throw new ApiError(403,'Admin required');
   if(method==='GET'){
     result=(await c.query('SELECT id,customer_id,message,created_at,read_at FROM customer_announcements ORDER BY created_at DESC,id DESC LIMIT 100')).rows;
   }else if(method==='POST'){
     const b=await body(req);
     if(b.confirm!==true || typeof b.message!=='string' || !b.message.trim() || b.message.length>500)
       throw new ApiError(400,'Invalid announcement');
     // Individual customer only; broadcast remains disabled.
     const target=uuid(b.customer_id);
     await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[target]);
     const recent=(await c.query("SELECT 1 FROM customer_announcements WHERE customer_id=$1 AND created_at>now()-interval '60 seconds' LIMIT 1",[target])).rowCount;
     if(recent)throw new ApiError(429,'Please wait 60 seconds');
     const inserted=await c.query("INSERT INTO customer_announcements(customer_id,message) SELECT id,$1 FROM customers WHERE status='active' AND role='customer' AND id=$2 RETURNING id",[b.message.trim(),target]);
     if(!inserted.rowCount)throw new ApiError(404,'Active customer not found');
     await audit('announcement.create',target);
     result={inbox_created:inserted.rowCount,inbox_id:inserted.rows[0].id,push_sent:false,deviceDeliveryVerified:false};status=201;
   }else throw new ApiError(405,'Method not allowed');
 }else if(path==='/v1/notifications/inbox'&&method==='GET'){
   result=await readInbox(c,user);
 }else if(path==='/v1/notifications/read'&&method==='POST'){
   const b=await body(req);result=await markInboxRead(c,user,b.id);
 }else throw new ApiError(405,'Method not allowed');
}
else if(path.startsWith('/v1/admin/notifications/')){
 if(user.role!=='admin') throw new ApiError(403,'Admin required');
 if(!stagingRegistrationAllowed() || process.env.GM264_NOTIFICATION_PREVIEW_ENABLED!=='true') throw new ApiError(503,'Notification preview unavailable');
 const ident=(await c.query('SELECT current_database() AS db,current_user AS role')).rows[0];
 if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app') throw new ApiError(503,'Notification database unavailable');
 if(method==='GET' && path==='/v1/admin/notifications/config'){
 result={preview_only:true,sms_connected:false,push_connected:false,delivery_enabled:false};
 }else if(method==='GET' && path==='/v1/admin/notifications/templates'){
 result=(await c.query('SELECT * FROM notification_templates ORDER BY created_at DESC LIMIT 100')).rows;
 }else if(method==='GET' && path==='/v1/admin/notifications/history'){
 result=(await c.query('SELECT id,template_id,channel,status,created_at FROM notification_preview_history ORDER BY created_at DESC LIMIT 100')).rows;
 }else if(method==='POST' && path==='/v1/admin/notifications/templates'){
 const b=await body(req);
 if(typeof b.channel!=='string'||!['sms','push','in_app','whatsapp'].includes(b.channel)||typeof b.language!=='string'||!['en','bn'].includes(b.language)||typeof b.name!=='string'||!b.name.trim()||b.name.length>100||typeof b.message!=='string'||!b.message.trim()||b.message.length>500) throw new ApiError(400,'Invalid template');
 result=(await c.query('INSERT INTO notification_templates(channel,language,name,message) VALUES($1,$2,$3,$4) RETURNING *',[b.channel,b.language,b.name.trim(),b.message.trim()])).rows[0];
 await audit('notification.template.create');status=201;
 }else if(method==='POST' && path==='/v1/admin/notifications/preview'){
 const b=await body(req);
 const template=(await c.query('SELECT id,channel FROM notification_templates WHERE id=$1',[uuid(b.template_id)])).rows[0];
 if(!template)throw new ApiError(404,'Template not found');
 result=(await c.query('INSERT INTO notification_preview_history(actor_id,template_id,channel) VALUES($1,$2,$3) RETURNING id,template_id,channel,status,created_at',[actor,template.id,template.channel])).rows[0];
 await audit('notification.preview.create');status=201;
 }else throw new ApiError(405,'Method not allowed');
}
else if(
 path.startsWith('/v1/community/') ||
 path.startsWith('/v1/admin/community/')
){
 if(!stagingRegistrationAllowed() ||
    process.env.GM260_COMMUNITY_ENABLED!=='true')
  throw new ApiError(503,'Community unavailable');

 const ident=(await c.query(
  'SELECT current_database() AS db,current_user AS role'
 )).rows[0];

 if(ident?.db!=='gm204_staging' ||
    ident?.role!=='gm_app')
  throw new ApiError(503,'Community database unavailable');

 const payload=method==='GET'?{}:await body(req);

 result=await community(
  c,user,path,method,payload
 );

 if(method!=='GET')
  await audit('community.'+String(method).toLowerCase());

 if(method==='POST')status=201;
}
else if(
 path.startsWith('/v1/support/chat/') ||
 path.startsWith('/v1/admin/support/chat/')
){
 if(!stagingRegistrationAllowed() ||
    process.env.GM260_SUPPORT_CHAT_ENABLED!=='true')
  throw new ApiError(503,'Support chat unavailable');

 const ident=(await c.query(
  'SELECT current_database() AS db,current_user AS role'
 )).rows[0];

 if(ident?.db!=='gm204_staging' ||
    ident?.role!=='gm_app')
  throw new ApiError(503,'Support database unavailable');

 const adminRoute=path.startsWith('/v1/admin/');

 if(adminRoute && user.role!=='admin')
  throw new ApiError(403,'Admin required');

 if(!adminRoute && user.role!=='customer')
  throw new ApiError(403,'Customer required');

 const route=path.replace('/v1/admin/','/v1/');

 if(route==='/v1/support/chat/replies'){
 if(!adminRoute || user.role!=='admin')
  throw new ApiError(403,'Admin required');

 if(method==='GET'){
  result=await listReplies(c,user);

 }else if(method==='POST'){
  const b=await body(req);
  if(b.id!==undefined)
   throw new ApiError(400,'New reply required');

  result=await saveReply(c,user,b);
  await audit('support.bot.reply.create');
  status=201;

 }else if(method==='PATCH'){
  const b=await body(req);
  if(b.id===undefined)
   throw new ApiError(400,'Reply ID required');

  result=await saveReply(c,user,b);
  await audit('support.bot.reply.update');

 }else if(method==='DELETE'){
  const b=await body(req);
  result=await disableReply(c,user,b.id);
  await audit('support.bot.reply.disable');

 }else{
  throw new ApiError(405,'Method not allowed');
 }
}
else if(route==='/v1/support/chat/conversations'){
  if(method==='GET'){
   result=await listConversations(c,user);
  }else if(method==='POST' && !adminRoute){
   result=await createConversation(c,user);
   await audit('support.chat.create');
   status=201;
  }else{
   throw new ApiError(405,'Method not allowed');
  }
 }else if(route==='/v1/support/chat/messages'){
  if(method==='GET'){
   const id=new URL(
    req.url??'/','http://localhost'
   ).searchParams.get('conversation_id');

   result=await listMessages(c,user,id);

  }else if(method==='POST'){
   result=await sendMessage(
    c,user,await body(req)
   );

   await audit('support.chat.message');
   status=201;
  }else{
   throw new ApiError(405,'Method not allowed');
  }
 }else{
  throw new ApiError(404,'Chat route not found');
 }
}
else if(method==='GET' && path==='/v1/support') result=(await c.query('SELECT id,subject,status,created_at FROM support_tickets WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 100',[actor])).rows;
   else if(method==='POST' && path==='/v1/support') {const b=await body(req);result=(await c.query('INSERT INTO support_tickets(customer_id,subject,message) VALUES($1,$2,$3) RETURNING id',[actor,text(b.subject),text(b.message,1,2000)])).rows[0];await audit('support.create');status=201;}

else if(method==='POST' && path==='/v1/admin/users') {
 if(user.role!=='admin')
   throw new ApiError(403,'Admin required');

 if(process.env.NODE_ENV!=='development' ||
    process.env.DEVELOPMENT_EDITION_ENABLED!=='true' ||
    process.env.SYNTHETIC_REQUESTS_ENABLED!=='true')
   throw new ApiError(503,'Sample account creation disabled');

 const b=await body(req);
 if(b.sampleOnly!==true)
   throw new ApiError(400,'Sample account required');

 let mobile=text(b.mobile,9,13);
 if(/^05[024568][0-9]{7}$/.test(mobile))
   mobile='+971'+mobile.slice(1);

 if(!/^\+9715[024568][0-9]{7}$/.test(mobile))
   throw new ApiError(400,'Valid UAE mobile required');

 const pass=password(b.password);
 if(pass!==b.confirmPassword)
   throw new ApiError(400,'Passwords do not match');

 const mail=mobile.slice(1)+'@uae.invalid';
 const hash=await hashPassword(pass);

 const row=(await c.query(
 'INSERT INTO customers(name,email,uae_mobile,password_hash,created_by,customer_care_name) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id',
 [text(b.name),mail,mobile,hash,user.id,user.name]
 )).rows[0];

 if(!row)
   throw new ApiError(409,'Sample account already exists');

 await audit('admin.customer.create',row.id);
 result={id:row.id,synthetic:true,phoneVerified:false};
 status=201;
}

else if(method==='GET' && path==='/v1/admin/users') result=await readAdminRecords(c,'users','',false,undefined);
   else if(method==='POST' && path==='/v1/admin/record-search'){
    const b=await body(req);const q=normalizeRecordQuery(b.query);
    if(!recordScope(b.scope)||q===null)throw new ApiError(400,'Invalid customer/request search');
    result=await readAdminRecords(c,b.scope,q,gm240,process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID);
   }
   else if(method==='GET' && path==='/v1/admin/support') result=(await c.query('SELECT id,customer_id,subject,message,status FROM support_tickets ORDER BY created_at DESC LIMIT 100')).rows;
   else if(method==='GET' && path==='/v1/admin/transactions') result=(await c.query('SELECT id,customer_id,status,created_at FROM transactions ORDER BY created_at DESC LIMIT 100')).rows;
   else if(method==='GET' && path==='/v1/admin/rates') result=(await c.query('SELECT pair,value,updated_at FROM rates')).rows;
   else if(method==='PATCH' && path==='/v1/admin/customer-profile') {
 const b=await body(req);
 if(user.role!=='admin')
   throw new ApiError(403,'Admin required');

 if(!stagingRegistrationAllowed())
   throw new ApiError(503,'Preview unavailable');

 const ident=(await c.query(
  'SELECT current_database() AS db,current_user AS role'
 )).rows[0];

 if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app')
   throw new ApiError(503,'Sample database unavailable');

 if(Object.keys(b).some(k=>
   !['id','name','customer_care_name'].includes(k)))
   throw new ApiError(400,'Unsupported field');

 const id=uuid(b.id);
 const name=text(b.name,1,100);
 const officer=b.customer_care_name===null
   ?null:text(b.customer_care_name,1,100);

 const updated=await c.query(
  `UPDATE customers
   SET name=$1,customer_care_name=$2
   WHERE id=$3 AND role='customer'
   RETURNING id`,
  [name,officer,id]
 );

 if(!updated.rowCount)
   throw new ApiError(404,'Customer not found');

 await audit('admin.customer.profile.update',id);
 result={ok:true};

} else if(method==='PATCH' && path==='/v1/admin/users') {
    const b=await body(req);const id=uuid(b.id);if(id===actor)throw new ApiError(400,'Cannot suspend your own account');
    if(!['active','suspended'].includes(String(b.status))) throw new ApiError(400,'Invalid status');
    await c.query('UPDATE customers SET status=$1 WHERE id=$2',[b.status,id]);
    if(b.status==='suspended')await c.query('DELETE FROM sessions WHERE customer_id=$1',[id]);await audit('admin.user.status',id);result={ok:true};
   } else if(method==='PATCH' && path==='/v1/admin/support') {
    const b=await body(req);if(!['open','in_progress','closed'].includes(String(b.status)))throw new ApiError(400,'Invalid status');
    const id=uuid(b.id);await c.query('UPDATE support_tickets SET status=$1 WHERE id=$2',[b.status,id]);await audit('admin.support.status',id);result={ok:true};
   } else if(method==='PUT' && path==='/v1/admin/rates') {
    const b=await body(req);const value=text(b.value,1,20);if(!/^\d{1,10}(\.\d{1,6})?$/.test(value)||Number(value)<=0)throw new ApiError(400,'Invalid rate');
    await c.query("INSERT INTO rates(pair,value) VALUES('AED/BDT',$1) ON CONFLICT(pair) DO UPDATE SET value=$1,updated_at=now()",[value]);await audit('admin.rate.configure','AED/BDT');result={ok:true,customerVisible:false};
   
} else if (method === 'POST' && (
  path === '/v1/deposit-requests' ||
  path === '/v1/deposit-requests/gallery'
)) {
  if (!gm240 && process.env.SYNTHETIC_REQUESTS_ENABLED !== 'true')
    throw new ApiError(503,'Synthetic requests disabled');

  if (user.role !== 'customer')
    throw new ApiError(403,'Customer access required');

  const b = await body(req,
    path === '/v1/deposit-requests/gallery' && (gm240 || (process.env.NODE_ENV === 'development' && process.env.DEVELOPMENT_EDITION_ENABLED === 'true'))
      ? 16 * 1024 * 1024 : 16384);
  if(!/^[0-9]{1,6}(\.[0-9]{1,2})?$/.test(String(b.amountAed)))throw new ApiError(400,'Exact decimal amount required');
  const amount = Number(b.amountAed);
  const limit=(await c.query('SELECT min_aed,max_aed FROM service_limits WHERE service=$1 AND enabled=true',[path.includes('deposit')?'add_money':'send_money'])).rows[0];
  if(limit&&(amount<Number(limit.min_aed)||amount>Number(limit.max_aed)))throw new ApiError(400,'Outside configured staging limits');
  const methodId = text(b.paymentMethodId,1,80);
  const key = text(b.idempotencyKey,1,80);
  const fixture = text(b.receiptFixtureKey,1,80);

  if (!Number.isFinite(amount) || amount < 0.01 || amount > 100000)
    throw new ApiError(400,'Invalid amount');

  if (!/^synthetic:[a-z0-9_-]+$/.test(fixture))
    throw new ApiError(400,'Synthetic fixture required');

  const pm = await c.query(
    'SELECT m.id FROM payment_methods m WHERE m.id=$1 AND m.enabled=false AND m.staging_enabled=true AND (NOT $2::boolean OR EXISTS (SELECT 1 FROM staging_payment_accounts a WHERE a.payment_method_id=m.id AND a.enabled=true))',
    [methodId,gm240]
  );
  if (!pm.rowCount)
    throw new ApiError(400,'Invalid payment method');

  const galleryUpload =
    path === '/v1/deposit-requests/gallery';

  let galleryImage: Buffer | null = null;
  let galleryMime: string | null = null;

  if (galleryUpload) {
    if (!gm240 && (process.env.NODE_ENV !== 'development' || process.env.DEVELOPMENT_EDITION_ENABLED !== 'true')) throw new ApiError(503,'Gallery test disabled');

    const encoded = b.receiptImage;

    if (typeof encoded !== 'string' ||
        encoded.length > 4 * Math.ceil(5 * 1024 * 1024 / 3))
      throw new ApiError(400,'Invalid sample image');

    const bytes = Buffer.from(encoded,'base64');
    if (bytes.length === 0 || bytes.length > 5 * 1024 * 1024)
      throw new ApiError(413,'Sample image too large');

    const detected = await fileTypeFromBuffer(bytes).catch(() => undefined);

    if (!detected ||
        !['image/jpeg','image/png','image/webp'].includes(detected.mime))
      throw new ApiError(400,'Invalid test receipt image');

    galleryMime = detected.mime;

    galleryImage = bytes;
  }

  const created = await c.query(
    `INSERT INTO deposit_requests
    (customer_id,payment_method_id,amount_aed,
     customer_reference,receipt_fixture_key,
     fixture_only,idempotency_key,
     sample_receipt_image,sample_receipt_mime)
    VALUES($1,$2,$3,$4,$5,true,$6,$7,$8)
    ON CONFLICT (customer_id,idempotency_key)
    WHERE idempotency_key IS NOT NULL
    DO NOTHING RETURNING id,status`,
    [actor,methodId,amount.toFixed(2),fixture,fixture,key,
    galleryUpload ? galleryImage :
    process.env.DEVELOPMENT_EDITION_ENABLED==='true'
      ? await readSampleReceipt(new URL(
          b.sampleReceipt === 'B'
            ? '../fixtures/sample-receipt-b.png'
            : '../fixtures/sample-receipt-a.png',
          import.meta.url))
      : null,
    galleryUpload ? galleryMime :
    process.env.DEVELOPMENT_EDITION_ENABLED==='true'
      ? 'image/png' : null]
  );

  if (!created.rowCount)
    throw new ApiError(409,'Duplicate request');

  await audit('deposit.fixture.create',created.rows[0].id);
  status=201;
  result={...created.rows[0],fixtureOnly:true,postingEnabled:false};

} else if (method === 'GET' && path === '/v1/deposit-requests') {
  const sandboxHistory = gm240 ? `
     UNION ALL
     SELECT top_up.id,'eps-sandbox-card',
      (top_up.amount_aed_minor::numeric / 100)::numeric(16,2),'successful',
      true,credit.created_at,credit.created_at,top_up.eps_payment_reference,credit.created_at
     FROM eps_sandbox_top_ups top_up
     JOIN dev_balance_events credit
       ON credit.idempotency_key=top_up.id AND credit.customer_id=top_up.customer_id
      AND credit.delta_minor=top_up.amount_aed_minor
     WHERE top_up.customer_id=$1 AND top_up.state='credited'` : '';
  result=(await c.query(
    `SELECT id,payment_method_id,amount_aed,status,
     fixture_only,created_at,updated_at,transaction_reference,reference_updated_at
     FROM deposit_requests
     WHERE customer_id=$1 AND fixture_only=true
     ${sandboxHistory}
     ORDER BY created_at DESC LIMIT 100`,
    [actor]
  )).rows;


} else if (method === 'POST' && path === '/v1/admin/sample-receipt') {
  if (user.role !== 'admin')
    throw new ApiError(403,'Admin access required');

  if (!gm240 && process.env.DEVELOPMENT_EDITION_ENABLED !== 'true')
    throw new ApiError(503,'Sample receipts disabled');

  const b = await body(req);
  const id = uuid(b.id);

  const receipt = (await c.query(
    `SELECT sample_receipt_mime,
     encode(sample_receipt_image,'base64') AS image
     FROM deposit_requests
     WHERE id=$1 AND fixture_only=true`,
    [id]
  )).rows[0];

  if (!receipt || !receipt.image)
    throw new ApiError(404,'Sample receipt unavailable');

  await audit('deposit.fixture.receipt.view',id);

  result={
    ...receipt,
    sampleOnly:true
  };

} else if (method === 'GET' && path === '/v1/admin/deposit-requests') {
  if(user.role!=='admin')throw new ApiError(403,'Admin access required');
  result=await readAdminRecords(c,'deposit-requests','',gm240,process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID);

} else if (method === 'PATCH' && ['/v1/admin/deposit-requests','/v1/admin/test-deposit-review'].includes(path)) {
  const restrictedTestReview=path === '/v1/admin/test-deposit-review';
  if(restrictedTestReview && !gm240) throw new ApiError(503,'Restricted test review unavailable');
  if (user.role !== 'admin')
    throw new ApiError(403,'Admin access required');

  if (!gm240 && process.env.SYNTHETIC_REQUESTS_ENABLED !== 'true')
    throw new ApiError(503,'Synthetic requests disabled');

  const b=await body(req);
  const id=uuid(b.id);
  const next=String(b.status);
  if(restrictedTestReview && (!['successful','rejected'].includes(next) || !['pending','under_review'].includes(String(b.expectedStatus)))) throw new ApiError(400,'Explicit test review and expected status required');
  const trx = next==='successful'
    ? String(b.transactionReference ?? '').trim().toUpperCase()
    : null;

  if (next==='successful' &&
      !/^TEST-[A-Z0-9-]{3,60}$/.test(trx ?? ''))
    throw new ApiError(400,'Valid test TRX ID required');

  const found=await c.query(
    `SELECT status,customer_id,fixture_only,receipt_fixture_key FROM deposit_requests
     WHERE id=$1 AND fixture_only=true
     FOR UPDATE`,[id]
  );

  if (!found.rowCount)
    throw new ApiError(404,'Request not found');

  if(restrictedTestReview && !testDepositReviewAllowed(gm240,await sampleReviewCustomer(c,gm240,process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID,found.rows[0].customer_id),found.rows[0])) throw new ApiError(403,'Eligible synthetic staging account required');
  if(gm240)await gm240Customer(c,found.rows[0].customer_id);
  const current=found.rows[0].status;
  if(b.expectedStatus!==undefined&&b.expectedStatus!==current)throw new ApiError(409,'Stale request; refresh required');

  const allowed =
    (current==='pending' &&
     ['under_review','successful','rejected','cancelled'].includes(next))
    ||
    (current==='under_review' &&
     ['successful','rejected','cancelled'].includes(next));

  if (!allowed)
    throw new ApiError(409,'Invalid status transition');

  await c.query(
    `UPDATE deposit_requests
     SET status=$1,reviewed_by=$2,
     reviewed_at=now(),updated_at=now(),
       transaction_reference=$4,
       reference_updated_at=CASE
         WHEN $4::text IS NOT NULL THEN now()
         ELSE NULL END,
       reference_updated_by=CASE
         WHEN $4::text IS NOT NULL THEN $2::uuid
         ELSE NULL END
     WHERE id=$3 AND fixture_only=true`,
    [next,actor,id,trx]
  );

  if (
    next === 'successful' && (gm240 || (process.env.DEVELOPMENT_EDITION_ENABLED === 'true' && process.env.NODE_ENV === 'development' && process.env.SYNTHETIC_REQUESTS_ENABLED === 'true'))
  ) {
    const control = (await c.query(
      'SELECT balance_enabled FROM development_control WHERE id=true FOR SHARE'
    )).rows[0];

    if (!control?.balance_enabled)
      throw new ApiError(503,'Preview balance disabled');

    const deposit = (await c.query(
      `SELECT customer_id,
       (amount_aed*100)::bigint AS delta_minor
       FROM deposit_requests
       WHERE id=$1 AND fixture_only=true`,
      [id]
    )).rows[0];

    if (!deposit)
      throw new ApiError(404,'Request not found');

    await c.query(
      'SELECT id FROM customers WHERE id=$1 FOR UPDATE',
      [deposit.customer_id]
    );

    await c.query(
      `INSERT INTO dev_balance_events
       (customer_id,actor_id,delta_minor,reason,idempotency_key)
       VALUES($1,$2,$3,$4,$5)`,
      [deposit.customer_id,actor,deposit.delta_minor,
       'TEST-DEPOSIT-'+id,id]
    );

    await audit('dev.balance.deposit',id);
  }

  if(restrictedTestReview && gm240 && next==='successful'){
    await transactionInbox(
      c,'deposit',id,found.rows[0].customer_id,gm240
    );
  }

  await audit('deposit.fixture.review',id);

  result={
    id,status:next,
    fixtureOnly:true,
    postingEnabled:false
  };


} else if (method === 'POST' && path === '/v1/send-money-requests') {
  if (!gm240 && process.env.SYNTHETIC_REQUESTS_ENABLED !== 'true')
    throw new ApiError(503,'Synthetic requests disabled');

  if (user.role !== 'customer')
    throw new ApiError(403,'Customer access required');

  const b = await body(req);
  if(!/^[0-9]{1,6}(\.[0-9]{1,2})?$/.test(String(b.amountAed)))throw new ApiError(400,'Exact decimal amount required');
  const amount = Number(b.amountAed);
  const limit=(await c.query('SELECT min_aed,max_aed FROM service_limits WHERE service=$1 AND enabled=true',[path.includes('deposit')?'add_money':'send_money'])).rows[0];
  if(limit&&(amount<Number(limit.min_aed)||amount>Number(limit.max_aed)))throw new ApiError(400,'Outside configured staging limits');
  const beneficiaryId = uuid(b.beneficiaryId);
  const key = text(b.idempotencyKey,1,80);

  if (!Number.isFinite(amount) || amount < 0.01 || amount > 100000)
    throw new ApiError(400,'Invalid amount');

  if (!/^synthetic:[a-z0-9_-]+$/.test(key))
    throw new ApiError(400,'Synthetic request required');

  const owner = await c.query(
    'SELECT id,provider,name,account,bank FROM beneficiaries WHERE id=$1 AND customer_id=$2',
    [beneficiaryId,actor]
  );

  if (!owner.rowCount)
    throw new ApiError(404,'Beneficiary not found');

  const provider = owner.rows[0].provider;

  const pricing = (await c.query(
    'SELECT provider,rate,fee_aed,min_aed,max_aed,enabled FROM provider_rates WHERE provider=$1',
    [provider]
  )).rows[0];

  if (!pricing || !pricing.enabled || pricing.rate == null)
    throw new ApiError(409,'Provider rate unavailable');

  if (amount < Number(pricing.min_aed) || amount > Number(pricing.max_aed))
    throw new ApiError(400,'Outside provider limits');

  const created = await c.query(
    `INSERT INTO service_requests
    (customer_id,request_type,amount_aed,beneficiary_id,idempotency_key,customer_note,provider_snapshot,rate_snapshot,fee_aed_snapshot,receiver_bdt,receiver_name_snapshot,receiver_account_snapshot,receiver_bank_snapshot)
    VALUES($1,'send_money',$2,$3,$4,'Synthetic request only',$5,$6,$7,round($2::numeric*$6::numeric,2),$8,$9,$10)
    ON CONFLICT(customer_id,idempotency_key)
    WHERE idempotency_key IS NOT NULL
    DO NOTHING RETURNING id,status,provider_snapshot,rate_snapshot,fee_aed_snapshot,receiver_bdt,receiver_name_snapshot,receiver_account_snapshot,receiver_bank_snapshot`,
    [actor,amount.toFixed(2),beneficiaryId,key,provider,pricing.rate,pricing.fee_aed,owner.rows[0].name,owner.rows[0].account,owner.rows[0].bank]
  );

  if (!created.rowCount)
    throw new ApiError(409,'Duplicate request');

  const id = created.rows[0].id;

  await c.query(
    `INSERT INTO service_request_events
    (request_id,actor_id,new_status)
    VALUES($1,$2,'pending')`,
    [id,actor]
  );

  await audit('send.fixture.create',id);

  status=201;
  result={
    ...created.rows[0],
    fixtureOnly:true,
    postingEnabled:false,
    payoutEnabled:false
  };

} else if (method === 'GET' && path === '/v1/send-money-requests') {
  if (user.role !== 'customer')
    throw new ApiError(403,'Customer access required');

  if (!gm240 && process.env.SYNTHETIC_REQUESTS_ENABLED !== 'true')
    throw new ApiError(503,'Synthetic requests disabled');

  result=(await c.query(
    `SELECT id,amount_aed,beneficiary_id,status,created_at,updated_at,transaction_reference,reference_updated_at,provider_snapshot,rate_snapshot,fee_aed_snapshot,receiver_bdt,receiver_name_snapshot,receiver_account_snapshot,receiver_bank_snapshot
    FROM service_requests
    WHERE customer_id=$1
    AND request_type='send_money'
    AND customer_note='Synthetic request only'
    AND idempotency_key LIKE 'synthetic:%'
    ORDER BY created_at DESC LIMIT 100`,
    [actor]
  )).rows;


} else if (method === 'GET' && path === '/v1/admin/send-money-requests') {
  if(user.role!=='admin')throw new ApiError(403,'Admin access required');
  result=await readAdminRecords(c,'send-money-requests','',gm240,process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID);

} else if (method === 'PATCH' && ['/v1/admin/send-money-requests','/v1/admin/test-send-review'].includes(path)) {
  const restrictedTestReview=path === '/v1/admin/test-send-review';
  if(restrictedTestReview && !gm240) throw new ApiError(503,'Restricted test review unavailable');
  if (user.role !== 'admin')
    throw new ApiError(403,'Admin access required');

  if (!gm240 && process.env.SYNTHETIC_REQUESTS_ENABLED !== 'true')
    throw new ApiError(503,'Synthetic requests disabled');

  const b=await body(req);
  const id=uuid(b.id);
  const next=String(b.status);
  if(restrictedTestReview && (!['successful','rejected'].includes(next) || !['pending','under_review'].includes(String(b.expectedStatus)))) throw new ApiError(400,'Explicit test review and expected status required');
  const trx = next==='successful'
    ? String(b.transactionReference ?? '').trim().toUpperCase()
    : null;

  if (next==='successful' &&
      !/^TEST-[A-Z0-9-]{3,60}$/.test(trx ?? ''))
    throw new ApiError(400,'Valid test TRX ID required');

  const found=await c.query(
    `SELECT status,customer_id,customer_note,idempotency_key,
    ((amount_aed+coalesce(fee_aed_snapshot,0))*100)::bigint AS debit_minor
    FROM service_requests
     WHERE id=$1 AND request_type='send_money'
       AND customer_note='Synthetic request only'
       AND idempotency_key LIKE 'synthetic:%'
     FOR UPDATE`,[id]
  );

  if (!found.rowCount)
    throw new ApiError(404,'Request not found');

  if(restrictedTestReview && !testSendReviewAllowed(gm240,await sampleReviewCustomer(c,gm240,process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID,found.rows[0].customer_id),found.rows[0])) throw new ApiError(403,'Eligible synthetic staging account required');
  if(gm240)await gm240Customer(c,found.rows[0].customer_id);
  const current=found.rows[0].status;
  if(b.expectedStatus!==undefined&&b.expectedStatus!==current)throw new ApiError(409,'Stale request; refresh required');

  const allowed=
    (current==='pending' &&
      ['under_review','successful','rejected','cancelled'].includes(next))
    ||
    (current==='under_review' &&
      ['successful','rejected','cancelled'].includes(next));

  if (!allowed)
    throw new ApiError(409,'Invalid status transition');

  if(next==='successful'){
    if(!gm240 && (process.env.NODE_ENV!=='development' || process.env.DEVELOPMENT_EDITION_ENABLED!=='true'))
      throw new ApiError(503,'Preview debit unavailable');

    const control=(await c.query(
      'SELECT balance_enabled FROM development_control WHERE id=true FOR SHARE'
    )).rows[0];

    if(!control?.balance_enabled)
      throw new ApiError(503,'Preview balance disabled');

    const customerId=found.rows[0].customer_id;
    const debit=BigInt(found.rows[0].debit_minor);

    if(debit<=0n || debit>10000000n)
      throw new ApiError(400,'Invalid preview debit');

    await c.query(
      'SELECT id FROM customers WHERE id=$1 FOR UPDATE',
      [customerId]
    );

    const balance=BigInt((await c.query(
      'SELECT coalesce(sum(delta_minor),0)::text AS n FROM dev_balance_events WHERE customer_id=$1',
      [customerId]
    )).rows[0].n);

    if(balance<debit)
      throw new ApiError(409,'Insufficient preview balance');

    await c.query(
      `INSERT INTO dev_balance_events
       (customer_id,actor_id,delta_minor,reason,idempotency_key)
       VALUES($1,$2,$3,$4,$5)`,
      [customerId,actor,(-debit).toString(),
       'TEST-SEND-'+id,id]
    );

    await audit('dev.balance.send',id);
  }


  await c.query(
    `UPDATE service_requests
     SET status=$1,reviewed_by=$2,
       reviewed_at=now(),updated_at=now(),
       transaction_reference=$4,
       reference_updated_at=CASE
         WHEN $4::text IS NOT NULL THEN now()
         ELSE NULL END,
       reference_updated_by=CASE
         WHEN $4::text IS NOT NULL THEN $2::uuid
         ELSE NULL END
     WHERE id=$3`,
    [next,actor,id,trx]
  );

  await c.query(
    `INSERT INTO service_request_events
     (request_id,actor_id,previous_status,new_status)
     VALUES($1,$2,$3,$4)`,
    [id,actor,current,next]
  );

  if(restrictedTestReview && gm240 && next==='successful'){
    await transactionInbox(
      c,'send',id,found.rows[0].customer_id,gm240
    );
  }

  await audit('send.fixture.review',id);

  result={
    id,status:next,
    fixtureOnly:true,
    postingEnabled:false,
    payoutEnabled:false
  };

} else if (method === 'PATCH' &&
  ['/v1/admin/deposit-reference',
   '/v1/admin/send-money-reference','/v1/admin/test-deposit-reference','/v1/admin/test-send-reference'].includes(path)) {
  const restrictedTestRef=path==='/v1/admin/test-deposit-reference'||path==='/v1/admin/test-send-reference';
  if(restrictedTestRef&&!gm240)throw new ApiError(503,'Restricted test reference edit unavailable');

  if (user.role !== 'admin')
    throw new ApiError(403,'Admin access required');

  if (!restrictedTestRef && process.env.SYNTHETIC_REQUESTS_ENABLED !== 'true')
    throw new ApiError(503,'Synthetic requests disabled');

  const b=await body(req);
  const id=uuid(b.id);
  const trx=String(b.transactionReference ?? '')
    .trim().toUpperCase();

  if (!/^TEST-[A-Z0-9-]{3,60}$/.test(trx))
    throw new ApiError(400,'Valid test TRX ID required');

  const deposit=path==='/v1/admin/deposit-reference'||path==='/v1/admin/test-deposit-reference';

  const table=deposit
    ? 'deposit_requests'
    : 'service_requests';

  const filter=deposit
    ? 'fixture_only=true'
    : "request_type='send_money' AND customer_note='Synthetic request only' AND idempotency_key LIKE 'synthetic:%'";

  const found=await c.query(
    `SELECT status,transaction_reference,${deposit?'customer_id,fixture_only,receipt_fixture_key':'customer_id,customer_note,idempotency_key'}
     FROM ${table}
     WHERE id=$1 AND ${filter}
     FOR UPDATE`,[id]
  );

  if (!found.rowCount)
    throw new ApiError(404,'Request not found');

  if(restrictedTestRef){
    const record=found.rows[0];
    const allowed=deposit?testDepositReviewAllowed(gm240,await sampleReviewCustomer(c,gm240,process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID,record.customer_id),record):testSendReviewAllowed(gm240,await sampleReviewCustomer(c,gm240,process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID,record.customer_id),record);
    if(!allowed)throw new ApiError(403,'Eligible synthetic staging account required');
    await gm240Customer(c,record.customer_id);
    if(b.expectedReference!==record.transaction_reference)throw new ApiError(409,'Stale test reference; refresh required');
  }
  if (found.rows[0].status !== 'successful')
    throw new ApiError(409,'Successful test request required');

  if (found.rows[0].transaction_reference !== trx) {
    try {
      await c.query(
        `UPDATE ${table}
         SET transaction_reference=$1,
         reference_updated_by=$2,
         reference_updated_at=now(),
         updated_at=now()
         WHERE id=$3 AND ${filter}`,
        [trx,actor,id]
      );
    } catch(e) {
      if ((e as {code?:string}).code==='23505')
        throw new ApiError(409,'Duplicate test TRX ID');
      throw e;
    }

    await audit(
      deposit ? 'deposit.reference.edit'
              : 'send.reference.edit',id
    );
  }

  result={
    id,
    status:'successful',
    transactionReference:trx,
    fixtureOnly:true,
    postingEnabled:false,
    payoutEnabled:false
  };

} else if (method === 'GET' && path === '/v1/eps-config') {
  const settings=(await c.query(
    'SELECT master_enabled,card_enabled,visa_enabled,mastercard_enabled,amex_enabled FROM public.eps_settings WHERE id=true'
  )).rows[0];

  if(!settings)
    throw new ApiError(503,'Payment configuration unavailable');

  const config=epsControls({
    EPS_ENABLED:String(settings.master_enabled),
    EPS_CARD_ENABLED:String(settings.card_enabled),
    EPS_VISA_ENABLED:String(settings.visa_enabled),
    EPS_MASTERCARD_ENABLED:String(settings.mastercard_enabled),
    EPS_AMEX_ENABLED:String(settings.amex_enabled)
  });
  const sandbox=epsSandboxSettings();
  const sandboxCheckoutAvailable=Boolean(sandbox && sandbox.customerId===user.id && user.role==='customer' &&
    Object.values(config.brands).some(Boolean) && await gm240Gate(c).catch(()=>false));

  result={
    cardConfigured:config.cardEnabled,
    brands:config.brands,
    currencies:config.currencies,
    showExchangeRate:false,
    paymentAvailable:false,
    realPaymentsEnabled:false,
    sandboxCheckoutAvailable,
    sandboxRatePaisaPerAed:sandboxCheckoutAvailable?sandbox?.ratePaisaPerAed:null
  };

} else if (method === 'GET' && path === '/v1/payment-methods') {
  result = (await c.query(
    'SELECT id, name, country, currency, logo_url, display_order, enabled FROM payment_methods ORDER BY display_order, id'
  )).rows.map(({ enabled, ...method }) => ({ ...method, enabled: false }));
} else throw new ApiError(404,'Not found');
  }
  await c.query('COMMIT');send(res,status,result);
 } catch(e) {
  await c.query('ROLLBACK').catch(()=>{});
  const status=e instanceof ApiError?e.status:((e as {code?:string}).code==='23505'?409:500);
  // Never log passwords, tokens, beneficiary accounts, request bodies or raw SQL errors.
  console.error(JSON.stringify({
event:'request.rejected',
actor,status,
dbCode: process.env.LOCAL_LOGIN_TESTING === 'true' &&
process.env.NODE_ENV === 'development' &&
e && typeof e === 'object' && 'code' in e
? String(e.code) : undefined
}));
  send(res,status,{error:e instanceof ApiError?e.message:'Request could not be completed'});
 } finally {c.release();}
});
server.requestTimeout=15000;server.headersTimeout=10000;
startCommunityReportScheduler(pool);

server.listen(Number(process.env.PORT ?? 3000),process.env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1');
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(()=>{void pool.end();}));
