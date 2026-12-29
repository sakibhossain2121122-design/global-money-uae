import assert from 'node:assert/strict';
import {test} from 'node:test';
import {testDepositReviewAllowed} from '../src/test-deposit-review.ts';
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
