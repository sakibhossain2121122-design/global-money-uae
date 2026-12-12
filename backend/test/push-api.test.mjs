import {test,mock} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const admin='a'.repeat(43);
const customer='b'.repeat(43);
const hash=s=>createHash('sha256').update(s).digest('hex');

let sends=0;
let db='gm204_staging';
let devices=[];


mock.module('../src/firebase/sender.ts',{
 namedExports:{
  sendTestPush:async()=>{sends++;}
 }
});

const client={
 async query(sql,args=[]){
  if(sql.includes('FROM sessions s')){
   const role=args[0]===hash(admin)?'admin':
    args[0]===hash(customer)?'customer':null;
   return {rows:role?[{
    id:'00000000-0000-4000-8000-000000000001',
    role,name:'Synthetic test'
   }]:[]};
  }
  if(sql.includes('current_database()'))
   return {rows:[{db,role:'gm_app'}]};
  if(sql.includes('pg_advisory_xact_lock'))
   return {rows:[]};
  if(sql.includes('FROM push_devices d'))
   return {rows:devices};
  if(sql.startsWith('INSERT INTO audit_logs'))
   return {rows:[]};
  assert.match(sql,/^(BEGIN|COMMIT|ROLLBACK)$/);
  return {rows:[]};
 },
 release(){}
};

class FakePool{
 on(){}
 async connect(){return client;}
 async end(){}
}

mock.module('pg',{
 defaultExport:{Pool:FakePool}
});

process.env.DATABASE_URL='unused-test-double';
process.env.PORT='3118';
process.env.GM264_PUSH_ENABLED='false';
process.env.DEVELOPMENT_EDITION_ENABLED='false';

await import('../src/server.ts');

async function request(token,method='POST',confirm=true){
 return fetch(
  'http://127.0.0.1:3118/v1/admin/push/test',
  {
   method,
   headers:{
    'Content-Type':'application/json',
    ...(token?{Authorization:'Bearer '+token}:{})
   },
   ...(method==='POST'?{
    body:JSON.stringify({confirmTest:confirm})
   }:{})
  }
 );
}

try{
 await test('Unauthenticated push rejected',async()=>{
  assert.equal((await request()).status,401);
 });
 await test('Customer push rejected',async()=>{
  assert.equal((await request(customer)).status,403);
 });
 await test('Admin GET rejected',async()=>{
  assert.equal((await request(admin,'GET')).status,405);
 });
 await test('Disabled delivery rejected',async()=>{
  assert.equal((await request(admin)).status,503);
 });
 await test('No Firebase sends attempted',()=>{
  assert.equal(sends,0);
 });

 process.env.GM204_ADMIN_REGISTRATION_ENABLED='true';
 process.env.GM204_PILOT_AUTH_ENABLED='true';
 process.env.SYNTHETIC_REQUESTS_ENABLED='false';
 process.env.GM264_PUSH_ENABLED='true';
 process.env.GM264_PUSH_REGISTRATION_ENABLED='true';
 process.env.GM264_PUSH_TEST_CUSTOMER_ID=
  '00000000-0000-4000-8000-000000000002';

 await test('Wrong database rejected',async()=>{
  db='wrong_db';
  assert.equal((await request(admin)).status,503);
  db='gm204_staging';
 });

 await test('Missing confirmation rejected',async()=>{
  assert.equal((await request(admin,'POST',false)).status,400);
 });

 await test('No eligible device rejected',async()=>{
  assert.equal((await request(admin)).status,409);
 });

 await test('Multiple devices rejected',async()=>{
  devices=[{token:'mock-one'},{token:'mock-two'}];
  assert.equal((await request(admin)).status,409);
  assert.equal(sends,0);
 });

 await test('Single test device accepted by mock sender',async()=>{
  devices=[{token:'mock-one'}];
  const r=await request(admin);
  assert.equal(r.status,200);
  assert.equal((await r.json()).status,'accepted_by_fcm');
  assert.equal(sends,1);
 });

 await test('Repeated send rate limited',async()=>{
  assert.equal((await request(admin)).status,429);
  assert.equal(sends,1);
 });
}finally{
 process.emit('SIGTERM');
}
