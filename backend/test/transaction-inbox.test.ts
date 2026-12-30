import test from 'node:test';
import assert from 'node:assert/strict';
import type {PoolClient} from 'pg';
import {transactionInbox} from '../src/transaction-inbox.ts';

test('Transaction inbox is restricted and uses server details',async()=>{
 const oldEnabled=process.env.GM265_TRANSACTION_INBOX_ENABLED;
 const oldCustomer=process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID;

 const customer='00000000-0000-4000-8000-000000000001';
 const request='00000000-0000-4000-8000-000000000002';

 const calls:{sql:string,args:any[]}[]=[];

 const c={
  async query(sql:string,args:any[]=[]){
   calls.push({sql,args});

   if(sql.includes('FROM service_requests'))
    return {rows:[{
     amount_aed:'50.00',
     transaction_reference:'TEST-3355',
     provider_snapshot:'bKash',
     rate_snapshot:'36.30',
     fee_aed_snapshot:'0.00',
     receiver_bdt:'1815.00'
    }]};

   if(sql.includes('to_char'))
    return {rows:[{
     stamp:'30 Dec 2026 07:15:00 AM'
    }]};

   return {rows:[],rowCount:1};
  }
 } as unknown as PoolClient;

 try{
  process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID=customer;

  process.env.GM265_TRANSACTION_INBOX_ENABLED='false';
  await transactionInbox(c,'send',request,customer);
  assert.equal(calls.length,0);

  process.env.GM265_TRANSACTION_INBOX_ENABLED='true';
  await transactionInbox(c,'send',request,'other-customer');
  assert.equal(calls.length,0);

  await transactionInbox(c,'send',request,customer);

  const inserts=calls.filter(x=>
   x.sql.includes('INSERT INTO customer_announcements'));

  assert.equal(inserts.length,1);
  assert.equal(inserts[0].args[0],customer);

  const message=inserts[0].args[1];

  for(const text of [
   'Send Money Successful (Staging)',
   '50.00 AED',
   'TEST-3355',
   '1815.00 BDT',
   '36.30 BDT/AED',
   '0.00 AED',
   'bKash',
   '30 Dec 2026',
   'Simulation only'
  ]) assert.ok(message.includes(text),text);

  assert.ok(message.length<=500);

 }finally{
  if(oldEnabled===undefined)
   delete process.env.GM265_TRANSACTION_INBOX_ENABLED;
  else process.env.GM265_TRANSACTION_INBOX_ENABLED=oldEnabled;

  if(oldCustomer===undefined)
   delete process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID;
  else process.env.GM264_ADD_MONEY_TEST_CUSTOMER_ID=oldCustomer;
 }
});
