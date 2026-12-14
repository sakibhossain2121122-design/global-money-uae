import {test} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {once} from 'node:events';import {randomUUID} from 'node:crypto';import pg from 'pg';import {readFile} from 'node:fs/promises';
const owner=process.env.TEST_DATABASE_URL,runtime=process.env.TEST_RUNTIME_DATABASE_URL;if(!owner||!runtime||!new URL(owner).pathname.endsWith('_test')||new URL(owner).hostname!=='127.0.0.1')throw Error('Disposable local test DB required');
const pool=new pg.Pool({connectionString:owner});await pool.query(await readFile(new URL('../sql/gm-app-permissions.sql',import.meta.url),'utf8'));
const child=spawn(process.execPath,['src/server.ts'],{env:{...process.env,DATABASE_URL:runtime,PORT:'3126',DEVELOPMENT_EDITION_ENABLED:'true',SYNTHETIC_REQUESTS_ENABLED:'true'},stdio:'ignore'});
async function api(path:string,method='GET',data?:unknown,token?:string){const r=await fetch('http://127.0.0.1:3126/v1/'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,body:await r.json()};}
try{let ready=false;for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:3126/health')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,100))}assert(ready);
 const password='Development-Only-123!';await api('auth/register','POST',{name:'Synthetic Admin16',email:'admin16@example.invalid',password});await pool.query("UPDATE customers SET role='admin' WHERE email='admin16@example.invalid'");const admin=(await api('auth/login','POST',{email:'admin16@example.invalid',password})).body.token;
 let customer='',id='';
 await test('UAE mobile synthetic OTP is expiring, attempt-limited and single-use',async()=>{
  const start=await api('dev/auth/start','POST',{mobile:'0501234567',name:'Synthetic Customer16',password});assert.equal(start.status,201);assert.equal(start.body.smsSent,false);id=start.body.id;assert.match(start.body.syntheticCode,/^[0-9]{6}$/);
  const wrong=start.body.syntheticCode==='000000'?'000001':'000000';assert.equal((await api('dev/auth/verify','POST',{id,code:wrong})).status,400);assert.equal((await pool.query('SELECT attempts FROM dev_enrollments WHERE id=$1',[id])).rows[0].attempts,1);
  assert.equal((await api('dev/auth/verify','POST',{id,code:start.body.syntheticCode})).status,200);assert.equal((await api('dev/auth/verify','POST',{id,code:start.body.syntheticCode})).status,400);
  customer=(await api('dev/auth/login','POST',{mobile:'+971501234567',password})).body.token;assert(customer);assert.equal((await api('me','GET',undefined,customer)).body.role,'customer');
  await pool.query('UPDATE dev_enrollments SET consumed=false,attempts=5 WHERE id=$1',[id]);assert.equal((await api('dev/auth/verify','POST',{id,code:start.body.syntheticCode})).status,400);
  await pool.query("UPDATE dev_enrollments SET attempts=0,expires_at=now()-interval '1 second' WHERE id=$1",[id]);assert.equal((await api('dev/auth/verify','POST',{id,code:start.body.syntheticCode})).status,400);
 });
 const customerId=(await api('me','GET',undefined,customer)).body.id;
 await test('sample KYC requires built-in fixtures and admin review, never real verification',async()=>{
  assert.equal((await api('dev/kyc','POST',{fixture:'SAMPLE-UAE-ID',document:'real'},customer)).status,400);
  const sample=await api('dev/kyc','POST',{fixture:'SAMPLE-UAE-ID'},customer);assert.equal(sample.status,201);
  assert.equal((await api('admin/dev/kyc','PATCH',{id:sample.body.id,status:'sample_verified'},customer)).status,403);
  assert.equal((await api('admin/dev/kyc','PATCH',{id:sample.body.id,status:'sample_verified'},admin)).status,200);
  assert.equal((await api('admin/dev/kyc','PATCH',{id:sample.body.id,status:'sample_rejected'},admin)).status,409);
  assert.equal((await api('dev/account','GET',undefined,customer)).body.identityVerified,false);
  assert.equal((await pool.query('SELECT kyc_status FROM customers WHERE id=$1',[customerId])).rows[0].kyc_status,'not_started');
 });
 await test('development Add/Deduct is immutable, idempotent, nonnegative and never wallet posting',async()=>{
  const data={customer_id:customerId,delta_minor:10000,reason:'TEST-DEV-CREDIT',idempotency_key:randomUUID()};
  assert.equal((await api('admin/dev/balances','POST',data,customer)).status,403);assert.equal((await api('admin/dev/balances','POST',data,admin)).status,200);assert.equal((await api('admin/dev/balances','POST',data,admin)).body.replayed,true);
  assert.equal((await api('admin/dev/balances','POST',{...data,delta_minor:1},admin)).status,409);
  assert.equal((await api('admin/dev/balances','POST',{...data,delta_minor:-2000,idempotency_key:randomUUID()},admin)).status,200);
  assert.equal((await api('admin/dev/balances','POST',{...data,delta_minor:-9000,idempotency_key:randomUUID()},admin)).status,409);
  const account=(await api('dev/account','GET',undefined,customer)).body;assert.equal(account.developmentBalanceMinor,'8000');assert.equal(account.spendable,false);
  await assert.rejects(()=>pool.query('DELETE FROM dev_balance_events'),/immutable/);
 });
 await test('central controls, limits and authorized HTTPS logos are validated',async()=>{
  assert.equal((await api('admin/dev/limits','PUT',{service:'send_money',min_aed:'1.00',max_aed:'50.00',enabled:true},admin)).status,200);
  assert.equal((await api('admin/dev/limits','PUT',{service:'send_money',min_aed:'60',max_aed:'50',enabled:true},admin)).status,400);
  const logo={id:'adcb',name:'ADCB',display_order:3,staging_enabled:true,logo_url:'http://localhost/logo',logo_authorized:true};assert.equal((await api('admin/payment-methods','PATCH',logo,admin)).status,400);
  assert.equal((await api('admin/payment-methods','PATCH',{...logo,logo_url:'https://example.invalid/logo.png'},admin)).status,200);
  assert.equal((await api('admin/payment-accounts','POST',{payment_method_id:'adcb',label:'Development TEST account',test_reference:'TEST-DEV-BANK-16',enabled:true},admin)).status,201);
  assert((await api('dev/payment-accounts','GET',undefined,customer)).body.every((a:{test_reference:string})=>a.test_reference.startsWith('TEST-')));
  const controls={otp_enabled:true,kyc_enabled:false,balance_enabled:true,maintenance:true,notice:'Development maintenance: synthetic data only.'};assert.equal((await api('admin/dev/control','PATCH',controls,admin)).status,200);
  assert.equal((await api('support','POST',{subject:'test',message:'test'},customer)).status,503);
  assert.equal((await api('admin/dev/control','PATCH',{...controls,maintenance:false,otp_enabled:false},admin)).status,200);
  assert.equal((await api('dev/auth/start','POST',{mobile:'0501234568',name:'No OTP',password})).status,503);
  assert.equal((await api('dev/kyc','POST',{fixture:'SAMPLE-PASSPORT'},customer)).status,503);
 });
 await test('real rails remain disabled and development units never enter financial tables',async()=>{
  for(const p of ['payments','payouts','wallet/credit','transfers','kyc/documents'])assert.equal((await api(p,'POST',{},customer)).status,503);
  for(const table of ['wallets','ledger_entries','ledger_journals','transactions'])assert.equal((await pool.query('SELECT count(*) FROM '+table)).rows[0].count,'0');
  const app=new pg.Pool({connectionString:runtime});try{await assert.rejects(()=>app.query('TRUNCATE dev_balance_events'));await assert.rejects(()=>app.query("UPDATE customers SET role='admin'"));}finally{await app.end()}
 });
}finally{const exit=once(child,'exit');child.kill('SIGTERM');await exit;await pool.end()}
