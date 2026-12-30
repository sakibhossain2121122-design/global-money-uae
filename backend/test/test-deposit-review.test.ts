import assert from 'node:assert/strict';
import {test} from 'node:test';
import {testDepositReviewAllowed,testSendReviewAllowed} from '../src/test-deposit-review.ts';
const account='11111111-1111-4111-8111-111111111111';
const fixture={customer_id:account,fixture_only:true,receipt_fixture_key:'synthetic:test-deposit'};
test('test review is opt-in and confined to the designated staging sample',()=>{
 assert.equal(testDepositReviewAllowed(true,account,fixture),true);
 assert.equal(testDepositReviewAllowed(false,account,fixture),false);
 assert.equal(testDepositReviewAllowed(true,undefined,fixture),false);
 assert.equal(testDepositReviewAllowed(true,'*',fixture),false);
 assert.equal(testDepositReviewAllowed(true,account,{...fixture,customer_id:'22222222-2222-4222-8222-222222222222'}),false);
 assert.equal(testDepositReviewAllowed(true,account,{...fixture,fixture_only:false}),false);
 assert.equal(testDepositReviewAllowed(true,account,{...fixture,receipt_fixture_key:'payment-receipt'}),false);
});

test('send review and reference eligibility reject non-test accounts and non-synthetic requests',()=>{
 const send={customer_id:account,customer_note:'Synthetic request only',idempotency_key:'synthetic:test-send'};
 assert.equal(testSendReviewAllowed(true,account,send),true);
 assert.equal(testSendReviewAllowed(false,account,send),false);
 assert.equal(testSendReviewAllowed(true,undefined,send),false);
 assert.equal(testSendReviewAllowed(true,account,{...send,customer_id:'22222222-2222-4222-8222-222222222222'}),false);
 assert.equal(testSendReviewAllowed(true,account,{...send,customer_note:'Payment'}),false);
 assert.equal(testSendReviewAllowed(true,account,{...send,idempotency_key:'real-payment'}),false);
});

test('multi-sample option remains scoped to staging and approved synthetic accounts',async()=>{
 const {sampleReviewCustomer}=await import('../src/gm240-add-money.ts');
 const other='22222222-2222-4222-8222-222222222222';
 const old=process.env.GM265_ALL_SAMPLE_REVIEWS_ENABLED;
 let queries=0;
 const db={query:async(_sql:string,params:unknown[])=>{queries++;return {rows:[{allowed:params[0]===other}]};}} as unknown as import('pg').PoolClient;
 try{
  delete process.env.GM265_ALL_SAMPLE_REVIEWS_ENABLED;
  assert.equal(await sampleReviewCustomer(db,true,account,other),account);
  assert.equal(queries,0);
  process.env.GM265_ALL_SAMPLE_REVIEWS_ENABLED='true';
  assert.equal(await sampleReviewCustomer(db,false,account,other),undefined);
  assert.equal(await sampleReviewCustomer(db,true,account,'*'),undefined);
  assert.equal(queries,0);
  const target=await sampleReviewCustomer(db,true,account,other);
  assert.equal(target,other);
  assert.equal(testDepositReviewAllowed(true,target,{...fixture,customer_id:other}),true);
  assert.equal(testDepositReviewAllowed(true,target,{...fixture,customer_id:other,fixture_only:false}),false);
  assert.equal(await sampleReviewCustomer(db,true,account,account),undefined);
 }finally{
  if(old===undefined)delete process.env.GM265_ALL_SAMPLE_REVIEWS_ENABLED;
  else process.env.GM265_ALL_SAMPLE_REVIEWS_ENABLED=old;
 }
});
