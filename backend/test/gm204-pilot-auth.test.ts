import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {PoolClient} from 'pg';
import {development16} from '../src/development16.ts';
import {digest,verifyPassword} from '../src/security.ts';

test('GM204 invitation is isolated, fails closed and preserves duplicate accounts',async()=>{
 const keys=['GM204_PILOT_AUTH_ENABLED','GM204_PILOT_MOBILE','GM204_ENROLLMENT_PASSWORD_SHA256','GM204_PILOT_INVITATIONS_JSON','GM204_PILOT_ADDITIONAL_INVITATIONS_JSON','DEVELOPMENT_EDITION_ENABLED','SYNTHETIC_REQUESTS_ENABLED','NODE_ENV'] as const;
 const before=keys.map(k=>process.env[k]);
 const pass='Synthetic-test-secret-only-1234567890';
 const form={mobile:'0500000001',name:'Sample customer',email:'',password:pass,confirmPassword:pass,fixture:'SAMPLE-UAE-ID',sampleOnly:true};
 let db='gm204_staging',role='gm_app',writes=0,maintenance=false;
 const accounts=new Map<string,{id:string,password_hash:string}>();
 const c={query:async(sql:string,args:unknown[]=[])=>{
  if(sql.startsWith('SELECT current_database'))return {rows:[{db,role}]};
  if(sql.startsWith('SELECT * FROM development_control'))return {rows:[{maintenance,kyc_enabled:true,otp_enabled:true}]};
  if(sql.startsWith('SELECT id,name,uae_mobile FROM customers')){const entry=[...accounts.entries()].find(([,row])=>row.id===args[0]);return {rows:entry?[{id:entry[1].id,name:'Sample customer',uae_mobile:entry[0]}]:[]};}
  if(sql.startsWith('SELECT id,fixture,status,updated_at FROM dev_kyc')){assert.equal(args.length,1);return {rows:[{id:'sample-kyc',fixture:'SAMPLE-UAE-ID',status:'sample_under_review'}]};}
  if(sql.startsWith('SELECT category,catalog_key,mime_type')){assert.match(sql,/WHERE enabled=true/);assert.match(sql,/octet_length/);assert.deepEqual(args,[]);return {rows:[{category:'uae',catalog_key:'sample',mime_type:'image/png',enabled:true,image:'c2FtcGxl'}]};}
  if(sql.startsWith('INSERT INTO customers')){const mobile=String(args[3]);if(accounts.has(mobile))return {rows:[]};const row={id:'sample-'+accounts.size,password_hash:String(args[1])};accounts.set(mobile,row);writes++;return {rows:[{id:row.id}]};}
  if(sql.startsWith('INSERT INTO dev_kyc')){writes++;return {rows:[]};}
  if(sql.startsWith('SELECT id,password_hash FROM customers')){assert.equal(args[1],true);const row=accounts.get(String(args[0]));return {rows:row?[row]:[]};}
  if(sql.startsWith('INSERT INTO sessions')){writes++;assert.match(String(args[0]),/^[0-9a-f]{64}$/);return {rows:[]};}
  throw Error('Unexpected SQL');
 }} as unknown as PoolClient;
 const call=(path='/v1/dev/auth/register',body:Record<string,unknown>=form,method='POST',user:{id:string;role:string}|null=null)=>development16({c,path,method,user,body:async()=>body,audit:async()=>{}});
 const denied=(status:number)=>(e:unknown)=>typeof e==='object'&&e!==null&&'status' in e&&e.status===status;
 try{
  delete process.env.GM204_PILOT_INVITATIONS_JSON;
  delete process.env.GM204_PILOT_ADDITIONAL_INVITATIONS_JSON;
  Object.assign(process.env,{GM204_PILOT_AUTH_ENABLED:'false',GM204_PILOT_MOBILE:'+971500000001',GM204_ENROLLMENT_PASSWORD_SHA256:digest(pass),DEVELOPMENT_EDITION_ENABLED:'false',SYNTHETIC_REQUESTS_ENABLED:'false',NODE_ENV:'production'});
  await assert.rejects(call(),denied(503));
  process.env.GM204_PILOT_AUTH_ENABLED='true';
  db='production';await assert.rejects(call(),denied(503));db='gm204_staging';
  role='gm204_owner';await assert.rejects(call(),denied(503));role='gm_app';
  process.env.SYNTHETIC_REQUESTS_ENABLED='true';await assert.rejects(call(),denied(503));process.env.SYNTHETIC_REQUESTS_ENABLED='false';
  await assert.rejects(call('/v1/dev/auth/start'),denied(503));
  await assert.rejects(call('/v1/dev/account',{},'GET'),denied(401));
  await assert.rejects(call(undefined,{...form,mobile:'0500000002'}),denied(403));
  await assert.rejects(call(undefined,{...form,password:'Different-Synthetic-Pass-12345',confirmPassword:'Different-Synthetic-Pass-12345'}),denied(403));
  await assert.rejects(call(undefined,{...form,sampleOnly:false}),denied(400));
  await assert.rejects(call(undefined,{...form,email:'real@example.com'}),denied(400));
  maintenance=true;await assert.rejects(call(),denied(503));maintenance=false;
  assert.equal(writes,0);
  const registered=await call();assert.equal(registered?.status,201);
  assert.deepEqual(registered?.data,{ok:true,synthetic:true,phoneVerified:false,identityVerified:false});
  const hash=accounts.get('+971500000001')!.password_hash;
  assert(await verifyPassword(pass,hash));assert.equal(writes,2);
  await assert.rejects(call(),denied(409));assert.equal(accounts.get('+971500000001')!.password_hash,hash);assert.equal(writes,2);
  await assert.rejects(call('/v1/dev/auth/login',{mobile:form.mobile,password:'Wrong-Synthetic-Pass-1234'}),denied(401));
  const logged=await call('/v1/dev/auth/login',{mobile:form.mobile,password:pass});
  assert.match((logged?.data as {token:string}).token,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(writes,3);
  const second='Another-synthetic-secret-only-23456789';
  const invites=[['+971500000001',digest(pass)],['+971500000002',digest(second)]];
  for(const malformed of ['not-json','[]',JSON.stringify([invites[0],invites[0]]),JSON.stringify([invites[0],['+971500000002',digest(pass)]])]){
   process.env.GM204_PILOT_INVITATIONS_JSON=malformed;
   await assert.rejects(call(),denied(503));
  }
  process.env.GM204_PILOT_INVITATIONS_JSON=JSON.stringify(invites);
  const other={...form,mobile:'0500000002',password:second,confirmPassword:second};
  await assert.rejects(call(undefined,{...other,password:pass,confirmPassword:pass}),denied(403));
  await assert.rejects(call(undefined,{...other,mobile:'0500000003'}),denied(403));
  assert.equal((await call(undefined,other))?.status,201);
  await assert.rejects(call(undefined,other),denied(409));
  assert.equal(accounts.size,2);
  assert(await verifyPassword(second,accounts.get('+971500000002')!.password_hash));
  await assert.rejects(call('/v1/dev/auth/login',{mobile:other.mobile,password:pass}),denied(401));
  for(const [mobile,password] of [[form.mobile,pass],[other.mobile,second]]){
   const result=await call('/v1/dev/auth/login',{mobile,password});
   assert.match((result?.data as {token:string}).token,/^[A-Za-z0-9_-]{43}$/);
  }
  assert.equal(writes,7);
  const original=process.env.GM204_PILOT_INVITATIONS_JSON;
  const third='Third-synthetic-secret-only-34567890';
  const extra=[['+971500000003',digest(third)]];
  for(const malformed of ['not-json','[]',JSON.stringify([invites[0]]),JSON.stringify([['+971500000003',digest(pass)]])]){
   process.env.GM204_PILOT_ADDITIONAL_INVITATIONS_JSON=malformed;
   await assert.rejects(call(),denied(503));
  }
  process.env.GM204_PILOT_ADDITIONAL_INVITATIONS_JSON=JSON.stringify(extra);
  const thirdForm={...form,mobile:'0500000003',password:third,confirmPassword:third};
  await assert.rejects(call(undefined,{...thirdForm,password:pass,confirmPassword:pass}),denied(403));
  assert.equal((await call(undefined,thirdForm))?.status,201);
  await assert.rejects(call(undefined,thirdForm),denied(409));
  assert.equal(accounts.size,3);
  assert.equal(accounts.get('+971500000001')!.password_hash,hash);
  assert.equal(process.env.GM204_PILOT_INVITATIONS_JSON,original);
  const extraLogin=await call('/v1/dev/auth/login',{mobile:thirdForm.mobile,password:third});
  assert.match((extraLogin?.data as {token:string}).token,/^[A-Za-z0-9_-]{43}$/);
  const originalLogin=await call('/v1/dev/auth/login',{mobile:form.mobile,password:pass});
  assert.match((originalLogin?.data as {token:string}).token,/^[A-Za-z0-9_-]{43}$/);
  await assert.rejects(call('/v1/dev/auth/start'),denied(503));
  const customer={id:accounts.get('+971500000001')!.id,role:'customer'};
  const logos=await call('/v1/catalog-logos',{},'GET',customer);
  assert.deepEqual(logos?.data,[{category:'uae',catalog_key:'sample',mime_type:'image/png',enabled:true,image:'c2FtcGxl'}]);
  await assert.rejects(call('/v1/catalog-logos',{},'GET'),denied(401));
  await assert.rejects(call('/v1/catalog-logos',{},'GET',{id:'unknown',role:'customer'}),denied(403));
  await assert.rejects(call('/v1/catalog-logos',{},'GET',{...customer,role:'admin'}),denied(403));
  await assert.rejects(call('/v1/catalog-logos',{},'POST',customer),denied(503));
  db='production';await assert.rejects(call('/v1/catalog-logos',{},'GET',customer),denied(503));db='gm204_staging';
  const dashboard=await call('/v1/dev/account',{},'GET',customer);
  assert.deepEqual(dashboard?.data,{development:true,synthetic:true,name:'Sample customer',uae_mobile:'+971500000001',control:{maintenance:false,otp_enabled:false,kyc_enabled:false,balance_enabled:false,notice:'Private sample preview. Payments and verification disabled.'},developmentBalanceMinor:null,unit:'DEV AED',spendable:false,kyc:{id:'sample-kyc',fixture:'SAMPLE-UAE-ID',status:'sample_under_review'},identityVerified:false,phoneVerified:false});
  await assert.rejects(call('/v1/dev/account',{},'GET',{id:'unknown',role:'customer'}),denied(403));
  await assert.rejects(call('/v1/dev/account',{},'GET',{...customer,role:'admin'}),denied(403));
  process.env.GM204_PILOT_INVITATIONS_JSON=JSON.stringify([invites[1]]);
  await assert.rejects(call('/v1/dev/account',{},'GET',customer),denied(403));
  process.env.GM204_PILOT_INVITATIONS_JSON=original;
  for(const path of ['/v1/dev/payment-accounts','/v1/dev/kyc','/v1/admin/dev/balances'])await assert.rejects(call(path,{},'GET',customer),denied(503));
  await assert.rejects(call('/v1/dev/account',{},'POST',customer),denied(503));
  db='production';await assert.rejects(call('/v1/dev/account',{},'GET',customer),denied(503));db='gm204_staging';
  assert.equal(writes,11);
 }finally{keys.forEach((k,i)=>{if(before[i]===undefined)delete process.env[k];else process.env[k]=before[i];});}
});

test('GM204 logo administration is isolated and requires admin and authorized image',async()=>{
 const {logoManagement}=await import('../src/logo-management.ts');
 const keys=['GM204_PILOT_AUTH_ENABLED','DEVELOPMENT_EDITION_ENABLED','SYNTHETIC_REQUESTS_ENABLED','NODE_ENV'] as const;
 const before=keys.map(k=>process.env[k]);
 let db='gm204_staging',role='gm_app',writes=0;
 const events:string[]=[];
 const c={query:async(sql:string,args:unknown[]=[])=>{
  if(sql.startsWith('SELECT current_database'))return {rows:[{db,role}]};
  if(sql.includes('FROM catalog_logos'))return {rows:[]};
  if(sql.includes('INSERT INTO catalog_logos')){writes++;assert.equal(args[0],'bd');assert.equal(args[1],'bKash');assert.equal(args[3],'image/png');return {rows:[],rowCount:1};}
  if(sql.includes('UPDATE catalog_logos')){writes++;return {rows:[],rowCount:1};}
  throw Error('Unexpected SQL');
 }} as unknown as PoolClient;
 const call=(method='GET',body:Record<string,unknown>={},userRole='admin',path='/v1/admin/logos')=>logoManagement({c,path,method,user:{id:'test-admin',role:userRole},body:async()=>body,audit:async a=>{events.push(a);}});
 const denied=(status:number)=>(e:unknown)=>typeof e==='object'&&e!==null&&'status' in e&&e.status===status;
 const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQ1sAAAAASUVORK5CYII=';
 try{
  Object.assign(process.env,{GM204_PILOT_AUTH_ENABLED:'true',DEVELOPMENT_EDITION_ENABLED:'false',SYNTHETIC_REQUESTS_ENABLED:'false',NODE_ENV:'production'});
  await assert.rejects(call('GET',{},'customer'),denied(403));
  await assert.rejects(call('GET',{},'customer','/v1/catalog-logos'),denied(503));
  db='other';await assert.rejects(call(),denied(503));db='gm204_staging';
  role='gm204_owner';await assert.rejects(call(),denied(503));role='gm_app';
  process.env.SYNTHETIC_REQUESTS_ENABLED='true';await assert.rejects(call(),denied(503));process.env.SYNTHETIC_REQUESTS_ENABLED='false';
  process.env.DEVELOPMENT_EDITION_ENABLED='true';await assert.rejects(call(),denied(503));process.env.DEVELOPMENT_EDITION_ENABLED='false';
  assert.deepEqual(await call(),{data:[]});
  await assert.rejects(call('POST',{category:'bd',catalog_key:'bKash',image}),denied(400));
  await assert.rejects(call('POST',{category:'bd',catalog_key:'bKash',image:'aGVsbG8=',authorized:true}),denied(400));
  assert.equal(writes,0);
  assert.deepEqual(await call('POST',{category:'bd',catalog_key:'bKash',image,authorized:true}),{data:{ok:true,staging:true}});
  await call('PATCH',{category:'bd',catalog_key:'bKash',enabled:false});
  assert.equal(writes,2);assert.deepEqual(events,['admin.logo.upload','admin.logo.toggle']);
 }finally{keys.forEach((k,i)=>{if(before[i]===undefined)delete process.env[k];else process.env[k]=before[i];});}
});

test('GM204 manual rate reflects saved configuration without enabling posting',async()=>{
 const {premium15}=await import('../src/premium15.ts');
 const keys=['GM204_PILOT_AUTH_ENABLED','DEVELOPMENT_EDITION_ENABLED','SYNTHETIC_REQUESTS_ENABLED'] as const;
 const before=keys.map(k=>process.env[k]);
 let db='gm204_staging',role='gm_app',value:string|null=null;
 const c={query:async(sql:string)=>{
  if(sql.startsWith('SELECT current_database'))return {rows:[{db,role}]};
  if(sql.startsWith('SELECT value,updated_at FROM rates'))return {rows:value===null?[]:[{value,updated_at:'fixture-time'}]};
  throw Error('Unexpected SQL; rate endpoint must be read only');
 }} as unknown as PoolClient;
 const call=()=>premium15({c,path:'/v1/rates',method:'GET',user:{id:'fixture-customer',role:'customer'},body:async()=>{throw Error('No body expected');},audit:async()=>{throw Error('No write expected');}});
 const denied=(status:number)=>(e:unknown)=>typeof e==='object'&&e!==null&&'status' in e&&e.status===status;
 try{
  Object.assign(process.env,{GM204_PILOT_AUTH_ENABLED:'true',DEVELOPMENT_EDITION_ENABLED:'false',SYNTHETIC_REQUESTS_ENABLED:'false'});
  assert.deepEqual((await call())?.data,{pair:'AED/BDT',value:null,updated_at:null,available:false,source:'admin_manual_staging',staging:true,postingEnabled:false,payoutEnabled:false});
  value='36.100000';
  assert.deepEqual((await call())?.data,{pair:'AED/BDT',value:'36.100000',updated_at:'fixture-time',available:true,source:'admin_manual_staging',staging:true,postingEnabled:false,payoutEnabled:false});
  value='35.900000';
  assert.deepEqual((await call())?.data,{pair:'AED/BDT',value:'35.900000',updated_at:'fixture-time',available:true,source:'admin_manual_staging',staging:true,postingEnabled:false,payoutEnabled:false});
  db='other';await assert.rejects(call(),denied(503));db='gm204_staging';
  role='gm204_owner';await assert.rejects(call(),denied(503));role='gm_app';
  process.env.SYNTHETIC_REQUESTS_ENABLED='true';await assert.rejects(call(),denied(503));process.env.SYNTHETIC_REQUESTS_ENABLED='false';
  process.env.GM204_PILOT_AUTH_ENABLED='false';assert.equal(await call(),null);
 }finally{keys.forEach((k,i)=>{if(before[i]===undefined)delete process.env[k];else process.env[k]=before[i];});}
});
