import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {PoolClient} from 'pg';
import {normalizeRecordQuery,recordScope,readAdminRecords} from '../src/admin-record-search.ts';
test('read-only parameterized name, mobile, and id lookup respects fixture eligibility',async()=>{
 const account='11111111-1111-4111-8111-111111111111';
 const sqls:{sql:string,params:unknown[]}[]=[];
 const row={customer_id:account,customer_name:'TEST SAMPLE',customer_mobile:'••••0000',amount_aed:'10.00',fixture_only:true,receipt_fixture_key:'synthetic:sample',customer_note:'Synthetic request only',idempotency_key:'synthetic:sample'};
 const client={query:async(sql:string,params:unknown[])=>{sqls.push({sql,params});return {rows:[row]};}} as unknown as PoolClient;
 const q="x' OR 1=1; --";
 const a=await readAdminRecords(client,'deposit-requests',q,false,account);
 assert.equal(a[0].test_review_allowed,false);
 assert.equal(a[0].amount_aed,'10.00');
 const s=await readAdminRecords(client,'send-money-requests',q,true,account);
 assert.equal(s[0].test_review_allowed,true);assert.equal(s[0].idempotency_key,undefined);
 await readAdminRecords(client,'users',q,false,undefined);
 assert(sqls.every(x=>x.sql.trim().startsWith('SELECT')&&!x.sql.includes(q)&&x.params[0]===q&&x.sql.includes('LIMIT 100')));
 assert.equal(normalizeRecordQuery('  TEST  SAMPLE  '),'TEST SAMPLE');
 assert.equal(normalizeRecordQuery('x'.repeat(121)),null);
 assert.equal(recordScope('transactions'),false);
});

test('configured sample balance is read only and never exposed to other customers',async()=>{
 const account='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
 const rows=[{id:account,name:'Synthetic sample'},{id:other,name:'Other'}];
 let allowed=true,enabled=true,queries=0;
 const client={query:async(sql:string)=>{queries++;assert(sql.trim().startsWith('SELECT'));if(sql.includes('SELECT EXISTS'))return {rows:[{allowed}]};if(sql.includes('dev_balance_events'))return {rows:enabled?[{minor:'2000'}]:[]};return {rows};}} as unknown as PoolClient;
 assert.equal((await readAdminRecords(client,'users',account,false,account))[0].simulated_balance_minor,undefined);
 assert.equal(queries,1);
 const found=await readAdminRecords(client,'users',account,true,account);
 assert.equal(found[0].simulated_balance_minor,'2000');assert.equal(found[1].simulated_balance_minor,undefined);
 allowed=false;assert.equal((await readAdminRecords(client,'users',account,true,account))[0].simulated_balance_minor,undefined);
 allowed=true;enabled=false;assert.equal((await readAdminRecords(client,'users',account,true,account))[0].simulated_balance_minor,undefined);
});
