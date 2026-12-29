import assert from 'node:assert/strict';
import {test} from 'node:test';
import {gatewayReadiness,verifyGatewayEvidence,type Intent,type ProviderEvidence,type GatewayAdapter} from '../src/gateway-readiness.ts';
const intent:Intent={kind:'deposit',requestId:'sample-request',amountMinor:1000,currency:'AED',merchantAccountId:'sample-merchant'};
const evidence:ProviderEvidence={...intent,provider:'fictional-unit-test',providerTransactionId:'TEST-EVIDENCE',state:'settled'};
const adapter=(e:ProviderEvidence|null):GatewayAdapter=>({provider:'fictional-unit-test',lookup:async()=>e});
test('no configured provider means no real payments, wallet posting or payout',async()=>{
 const r=gatewayReadiness();
 assert.equal(r.gatewayConnected,false);assert.equal(r.realPaymentsEnabled,false);assert.equal(r.walletPostingEnabled,false);assert.equal(r.payoutsEnabled,false);
 assert.deepEqual(await verifyGatewayEvidence(intent),{eligible:false,reason:'gateway_not_connected'});
});
test('verification rejects pending, mismatched amount, merchant, request, provider or currency',async()=>{
 for(const e of [null,{...evidence,state:'pending' as const},{...evidence,amountMinor:1},{...evidence,merchantAccountId:'other'},{...evidence,requestId:'other'},{...evidence,provider:'other'},{...evidence,currency:'BDT'},{...evidence,kind:'payout' as const},{...evidence,providerTransactionId:''}])
  assert.equal((await verifyGatewayEvidence(intent,adapter(e))).eligible,false);
 assert.equal((await verifyGatewayEvidence(intent,{provider:'fictional-unit-test',lookup:async()=>{throw Error('offline');}})).eligible,false);
 assert.equal((await verifyGatewayEvidence({...intent,amountMinor:-1},adapter(evidence))).eligible,false);
 assert.equal((await verifyGatewayEvidence(intent,adapter(evidence))).eligible,true);
});
