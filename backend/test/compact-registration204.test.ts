import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import pg from 'pg';

// Never run against a hosted or production database.
const owner = process.env.TEST_DATABASE_URL;
const runtime = process.env.TEST_RUNTIME_DATABASE_URL;
if (!owner || !runtime) throw Error('Disposable local test URLs required');
const a = new URL(owner), b = new URL(runtime);
if ([a,b].some(u => u.hostname !== '127.0.0.1' || !u.pathname.endsWith('_test')) ||
    a.pathname !== b.pathname || (a.port || '5432') !== (b.port || '5432') ||
    b.username !== 'gm_app' || a.username === 'gm_app' ||
    a.search || b.search)
  throw Error('Owner and gm_app must point to the same disposable local _test database');

const pool = new pg.Pool({connectionString:owner});
const app = new pg.Pool({connectionString:runtime});
const portProbe = createServer();
portProbe.listen(0,'127.0.0.1');
await once(portProbe,'listening');
const address=portProbe.address();
if (!address || typeof address === 'string') throw Error('Local port unavailable');
const port=address.port;
await new Promise<void>((resolve,reject)=>portProbe.close(err=>err?reject(err):resolve()));
let child: ReturnType<typeof spawn> | undefined;
try {
  for (const [db, role] of [[pool,decodeURIComponent(a.username)],[app,'gm_app']] as const) {
    const {rows:[r]}=await db.query('SELECT current_database() AS db, current_user AS role');
    assert.equal(r.db,decodeURIComponent(a.pathname.slice(1)));
    assert.equal(r.role,role);
  }
  const control=(await pool.query('SELECT kyc_enabled,maintenance FROM development_control WHERE id=true')).rows[0];
  assert.equal(control?.kyc_enabled,true,'Sample KYC must be enabled in disposable test DB');
  assert.equal(control?.maintenance,false,'Test DB must not be in maintenance');
  child=spawn(process.execPath,['src/server.ts'],{env:{...process.env,
    DATABASE_URL:runtime,PORT:String(port),RENDER:'false',NODE_ENV:'development',
    DEVELOPMENT_EDITION_ENABLED:'true',SYNTHETIC_REQUESTS_ENABLED:'true',
    LOCAL_LOGIN_TESTING:'false'},stdio:'ignore'});
  const base='http://127.0.0.1:'+port;
  let ready=false;
  for(let i=0;i<100;i++){
    if(child.exitCode!==null) throw Error('Test server exited');
    try{if((await fetch(base+'/health')).ok){ready=true;break;}}catch{}
    await new Promise(r=>setTimeout(r,100));
  }
  assert(ready,'Local test server not ready');
  async function api(path:string,method='POST',data?:unknown,token?:string){
    const r=await fetch(base+'/v1/'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data===undefined?undefined:JSON.stringify(data)});
    return {status:r.status,body:await r.json()};
  }
  const suffix=String(randomInt(1000000,10000000));
  const mobile='050'+suffix;
  const email='compact-'+randomUUID()+'@example.invalid';
  const password='Synthetic-Compact-Only-123!';
  const form={name:'Synthetic Compact Customer',mobile,email,password,confirmPassword:password,fixture:'SAMPLE-UAE-ID',sampleOnly:true};
  assert.equal((await api('dev/auth/register','POST',{...form,confirmPassword:'Mismatch'})).status,400);
  assert.equal((await api('dev/auth/register','POST',{...form,sampleOnly:false})).status,400);
  assert.equal((await api('dev/auth/register','POST',{...form,email:'not-a-fixture@example.com'})).status,400);
  assert.equal((await pool.query('SELECT id FROM customers WHERE email=$1 OR uae_mobile=$2',[email,'+971'+mobile.slice(1)])).rowCount,0);
  const registered=await api('dev/auth/register','POST',form);
  assert.equal(registered.status,201);
  assert.equal(registered.body.synthetic,true);
  assert.equal(registered.body.phoneVerified,false);
  assert.equal(registered.body.identityVerified,false);
  assert.equal((await api('dev/auth/register','POST',form)).status,409);
  assert.equal((await api('dev/auth/login','POST',{mobile,password:'Wrong-Synthetic-123!'})).status,401);
  const login=await api('dev/auth/login','POST',{mobile,password});
  assert.equal(login.status,200);
  assert.equal(login.body.synthetic,true);
  assert.match(login.body.token,/^[A-Za-z0-9_-]{43}$/);
  const me=await api('me','GET',undefined,login.body.token);
  assert.equal(me.status,200);
  assert.equal(me.body.role,'customer');
  assert.equal(me.body.uae_mobile,'+971'+mobile.slice(1));
  const stored=(await pool.query('SELECT kyc_status FROM customers WHERE id=$1',[me.body.id])).rows[0];
  assert.equal(stored.kyc_status,'not_started');
  const fixtures=(await pool.query('SELECT fixture FROM dev_kyc WHERE customer_id=$1',[me.body.id])).rows;
  assert.deepEqual(fixtures,[{fixture:'SAMPLE-UAE-ID'}]);
  assert.equal((await api('wallet/credit','POST',{},login.body.token)).status,503);
  console.log('PASS: compact sample registration, validation, duplicate protection, mobile login, profile and disabled real wallet credit');
}finally{
  if(child && child.exitCode===null && child.signalCode===null){const exit=once(child,'exit');child.kill('SIGTERM');await exit;}
  await app.end();
  await pool.end();
}
