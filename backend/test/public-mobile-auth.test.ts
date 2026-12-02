import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {PoolClient} from 'pg';
import {publicMobileAuth,twilioVerifier,uaeMobile} from '../src/public-mobile-auth.ts';
import {verifyPassword} from '../src/security.ts';

test('verified registration is disabled by default and preserves existing accounts',async()=>{
 const env:Record<string,string>={GM204_PUBLIC_MOBILE_ACCOUNTS_ENABLED:'false',GM204_PUBLIC_REGISTRATION_ENABLED:'true',GM204_PILOT_AUTH_ENABLED:'true',DEVELOPMENT_EDITION_ENABLED:'false',SYNTHETIC_REQUESTS_ENABLED:'false'};
 let db='gm204_staging',role='gm_app',maintenance=false,approved=false,sends=0,writes=0,country:string|null='AE';
 const accounts=new Map<string,{id:string,email:string,password_hash:string}>();
 const c={query:async(sql:string,args:unknown[]=[])=>{
  if(sql.startsWith('SELECT current_database'))return {rows:[{db,role}]};
  if(sql.startsWith('SELECT maintenance'))return {rows:[{maintenance}]};
  if(sql.startsWith('INSERT INTO customers')){assert.equal(args.length,4);const mobile=String(args[3]);if(accounts.has(mobile))return {rows:[]};const row={id:'fixture-'+accounts.size,email:String(args[0]),password_hash:String(args[1])};accounts.set(mobile,row);writes++;return {rows:[row]};}
  if(sql.startsWith('SELECT id,password_hash FROM customers')){const row=accounts.get(String(args[0]));return {rows:row&&args.slice(1).includes(row.email)?[row]:[]};}
  if(sql.startsWith('INSERT INTO sessions')){assert.match(String(args[0]),/^[a-f0-9]{64}$/);writes++;return {rows:[]};}
  throw Error('Unexpected SQL');
 }} as unknown as PoolClient;
 const form={mobile:'0500000101',name:'Fixture account',password:'Fixture-only-long-password-123',confirmPassword:'Fixture-only-long-password-123',code:'123456',consent:true};
 const call=(action:string,b:Record<string,unknown>=form)=>publicMobileAuth({c,path:'/v1/auth/mobile/'+action,body:async()=>b,audit:async()=>{},env,trustedCountry:async()=>country,verifier:{start:async()=>{sends++;},check:async()=>approved}});
 const denied=(status:number)=>(e:unknown)=>typeof e==='object'&&e!==null&&'status' in e&&e.status===status;
 await assert.rejects(call('register'),denied(503));env.GM204_PUBLIC_MOBILE_ACCOUNTS_ENABLED='true';
 db='production';await assert.rejects(call('start'),denied(503));db='gm204_staging';
 role='gm204_owner';await assert.rejects(call('start'),denied(503));role='gm_app';
 maintenance=true;await assert.rejects(call('start'),denied(503));maintenance=false;
 env.SYNTHETIC_REQUESTS_ENABLED='true';await assert.rejects(call('start'),denied(503));env.SYNTHETIC_REQUESTS_ENABLED='false';
 await assert.rejects(call('start',{...form,consent:false}),denied(400));assert.equal(sends,0);
 await assert.rejects(call('register'),denied(400));assert.equal(writes,0);
 assert.equal((await call('start')).status,202);assert.equal(sends,1);
 approved=true;
 const registered=await call('register');assert.equal(registered.status,201);
 assert.deepEqual(registered.data,{ok:true,phoneVerified:true,identityVerified:false,financialServicesEnabled:false});
 const saved=accounts.get('+971500000101')!.password_hash;
 assert(await verifyPassword(form.password,saved));
 await assert.rejects(call('register'),denied(409));assert.equal(accounts.get('+971500000101')!.password_hash,saved);
 const old='+971500000102';accounts.set(old,{id:'old-fixture',email:'sample@uae.invalid',password_hash:saved});
 await assert.rejects(call('register',{...form,mobile:old}),denied(409));
 await assert.rejects(call('login',{...form,mobile:old}),denied(401));
 const other={...form,mobile:'0500000103',password:'Second-fixture-password-456',confirmPassword:'Second-fixture-password-456'};
 assert.equal((await call('register',other)).status,201);
 await assert.rejects(call('login',{...form,password:other.password}),denied(401));
 assert.match((await call('login')).data.token!,/^[A-Za-z0-9_-]{43}$/);
 env.GM204_PUBLIC_REGISTRATION_ENABLED='false';await assert.rejects(call('start',other),denied(503));
 assert.equal((await call('login',other)).status,200);
 assert.equal(accounts.size,3);
 env.GM204_PUBLIC_REGISTRATION_ENABLED='true';
 env.GM204_PUBLIC_OTP_REQUIRED='false';
 const unverified={...form,mobile:'0500000106',acceptUnverified:true,code:undefined};
 country='BD';await assert.rejects(call('register',unverified),denied(403));
 country=null;await assert.rejects(call('register',unverified),denied(403));
 country='AE';
 await assert.rejects(publicMobileAuth({c,path:'/v1/auth/mobile/register',body:async()=>unverified,audit:async()=>{},env}),denied(503));
 await assert.rejects(call('start',unverified),denied(503));
 await assert.rejects(call('register',{...unverified,acceptUnverified:false}),denied(400));
 const unverifiedResult=await call('register',unverified);
 assert.deepEqual(unverifiedResult.data,{ok:true,phoneVerified:false,identityVerified:false,financialServicesEnabled:false});
 assert.equal(accounts.get('+971500000106')?.email,'971500000106@unverified-mobile.invalid');
 await assert.rejects(call('register',unverified),denied(409));
 env.GM204_PUBLIC_OTP_REQUIRED='true';
 assert.equal((await call('login',unverified)).status,200);
 assert.equal(sends,1);assert.equal(accounts.size,4);
});
test('provider fails closed unless approved mobile and service match',async()=>{
 const service='VA'+'a'.repeat(32),key='SK'+'b'.repeat(32);
 const env={GM204_VERIFY_SERVICE_SID:service,GM204_VERIFY_API_KEY_SID:key,GM204_VERIFY_API_KEY_SECRET:'fixture-only'};
 assert.throws(()=>twilioVerifier({}));
 assert.equal(uaeMobile('0500000104'),'+971500000104');
 assert.throws(()=>uaeMobile('123456'));
 const mobile='+971500000104';
 let result:Record<string,unknown>={status:'approved',valid:true,to:mobile,service_sid:service};
 const request=(async()=>new Response(JSON.stringify(result),{status:200})) as typeof fetch;
 const verifier=twilioVerifier(env,request);
 assert.equal(await verifier.check(mobile,'123456'),true);
 result={...result,to:'+971500000105'};assert.equal(await verifier.check(mobile,'123456'),false);
 result={...result,to:mobile,valid:false};assert.equal(await verifier.check(mobile,'123456'),false);
 result={...result,status:'pending',valid:true};assert.equal(await verifier.check(mobile,'123456'),false);
 result={...result,status:'approved',service_sid:'other'};assert.equal(await verifier.check(mobile,'123456'),false);
});
