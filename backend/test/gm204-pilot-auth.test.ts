import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {PoolClient} from 'pg';
import {development16} from '../src/development16.ts';
import {digest,verifyPassword} from '../src/security.ts';

test('GM204 invitation is isolated, fails closed and preserves duplicate accounts',async()=>{
 const keys=['GM204_PILOT_AUTH_ENABLED','GM204_PILOT_MOBILE','GM204_ENROLLMENT_PASSWORD_SHA256','DEVELOPMENT_EDITION_ENABLED','SYNTHETIC_REQUESTS_ENABLED','NODE_ENV'] as const;
 const before=keys.map(k=>process.env[k]);
 const pass='Synthetic-test-secret-only-1234567890';
 const form={mobile:'0500000001',name:'Sample customer',email:'',password:pass,confirmPassword:pass,fixture:'SAMPLE-UAE-ID',sampleOnly:true};
 let db='gm204_staging',role='gm_app',stored='',writes=0,maintenance=false;
 const c={query:async(sql:string,args:unknown[]=[])=>{
  if(sql.startsWith('SELECT current_database'))return {rows:[{db,role}]};
  if(sql.startsWith('SELECT * FROM development_control'))return {rows:[{maintenance,kyc_enabled:true,otp_enabled:true}]};
  if(sql.startsWith('INSERT INTO customers')){if(stored)return {rows:[]};stored=String(args[1]);writes++;return {rows:[{id:'sample-id'}]};}
  if(sql.startsWith('INSERT INTO dev_kyc')){writes++;return {rows:[]};}
  if(sql.startsWith('SELECT id,password_hash FROM customers')){assert.equal(args[1],true);return {rows:stored?[{id:'sample-id',password_hash:stored}]:[]};}
  if(sql.startsWith('INSERT INTO sessions')){writes++;assert.match(String(args[0]),/^[0-9a-f]{64}$/);return {rows:[]};}
  throw Error('Unexpected SQL');
 }} as unknown as PoolClient;
 const call=(path='/v1/dev/auth/register',body:Record<string,unknown>=form,method='POST')=>development16({c,path,method,user:null,body:async()=>body,audit:async()=>{}});
 const denied=(status:number)=>(e:unknown)=>typeof e==='object'&&e!==null&&'status' in e&&e.status===status;
 try{
  Object.assign(process.env,{GM204_PILOT_AUTH_ENABLED:'false',GM204_PILOT_MOBILE:'+971500000001',GM204_ENROLLMENT_PASSWORD_SHA256:digest(pass),DEVELOPMENT_EDITION_ENABLED:'false',SYNTHETIC_REQUESTS_ENABLED:'false',NODE_ENV:'production'});
  await assert.rejects(call(),denied(503));
  process.env.GM204_PILOT_AUTH_ENABLED='true';
  db='production';await assert.rejects(call(),denied(503));db='gm204_staging';
  role='gm204_owner';await assert.rejects(call(),denied(503));role='gm_app';
  process.env.SYNTHETIC_REQUESTS_ENABLED='true';await assert.rejects(call(),denied(503));process.env.SYNTHETIC_REQUESTS_ENABLED='false';
  await assert.rejects(call('/v1/dev/auth/start'),denied(503));
  await assert.rejects(call('/v1/dev/account',{},'GET'),denied(503));
  await assert.rejects(call(undefined,{...form,mobile:'0500000002'}),denied(403));
  await assert.rejects(call(undefined,{...form,password:'Different-Synthetic-Pass-12345',confirmPassword:'Different-Synthetic-Pass-12345'}),denied(403));
  await assert.rejects(call(undefined,{...form,sampleOnly:false}),denied(400));
  await assert.rejects(call(undefined,{...form,email:'real@example.com'}),denied(400));
  maintenance=true;await assert.rejects(call(),denied(503));maintenance=false;
  assert.equal(writes,0);
  const registered=await call();assert.equal(registered?.status,201);
  assert.deepEqual(registered?.data,{ok:true,synthetic:true,phoneVerified:false,identityVerified:false});
  assert(await verifyPassword(pass,stored));assert.equal(writes,2);
  const hash=stored;
  await assert.rejects(call(),denied(409));assert.equal(stored,hash);assert.equal(writes,2);
  await assert.rejects(call('/v1/dev/auth/login',{mobile:form.mobile,password:'Wrong-Synthetic-Pass-1234'}),denied(401));
  const logged=await call('/v1/dev/auth/login',{mobile:form.mobile,password:pass});
  assert.match((logged?.data as {token:string}).token,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(writes,3);
 }finally{keys.forEach((k,i)=>{if(before[i]===undefined)delete process.env[k];else process.env[k]=before[i];});}
});
