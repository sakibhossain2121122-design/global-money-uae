/** Provider-neutral integration contract. No production adapter is installed.
 * The adapter is server-side only; never construct evidence from a client payload,
 * receipt image, PIN, OTP, or manually supplied transaction reference.
 */
export type Intent = Readonly<{
 kind:'deposit'|'payout'; requestId:string; amountMinor:number; currency:string;
 merchantAccountId:string;
}>;
export type ProviderEvidence = Readonly<{
 provider:string; providerTransactionId:string; merchantAccountId:string;
 requestId:string; amountMinor:number; currency:string;
 kind:'deposit'|'payout'; state:'pending'|'settled'|'failed';
}>;
export interface GatewayAdapter {
 readonly provider:string;
 /** Must perform authenticated server-to-server lookup with the provider. */
 lookup(intent:Intent):Promise<ProviderEvidence|null>;
}
export type Verification = {eligible:false;reason:string}|{eligible:true;evidence:ProviderEvidence};
/** This is a verification prerequisite, not a posting/approval operation.
 * A future transactional ledger must check unique provider transaction ID and
 * request ID, reconcile the destination, enforce funds and authorizations,
 * and commit status plus ledger atomically after a successful result.
 */
export async function verifyGatewayEvidence(intent:Intent,adapter?:GatewayAdapter):Promise<Verification>{
 if(!adapter)return {eligible:false,reason:'gateway_not_connected'};
 if(!Number.isSafeInteger(intent.amountMinor)||intent.amountMinor<=0||
    !intent.requestId||!intent.merchantAccountId||
    !['deposit','payout'].includes(intent.kind)||intent.currency!=='AED')
  return {eligible:false,reason:'invalid_intent'};
 let evidence:ProviderEvidence|null;
 try{evidence=await adapter.lookup(intent);}catch{return {eligible:false,reason:'provider_unavailable'};}
 if(!evidence||evidence.state!=='settled')return {eligible:false,reason:'settlement_not_confirmed'};
 if(!evidence.providerTransactionId?.trim()||evidence.provider!==adapter.provider||
    evidence.kind!==intent.kind||evidence.requestId!==intent.requestId||
    evidence.merchantAccountId!==intent.merchantAccountId||
    evidence.currency!==intent.currency||evidence.amountMinor!==intent.amountMinor)
  return {eligible:false,reason:'provider_evidence_mismatch'};
 return {eligible:true,evidence};
}
/** Deliberately static until a reviewed provider adapter and ledger are installed.
 * Environment flags alone cannot mark payments enabled.
 */
export function gatewayReadiness(){
 return {
  mode:'staging',gatewayConnected:false,realPaymentsEnabled:false,
  walletPostingEnabled:false,payoutsEnabled:false,manualReferenceVerifiesPayment:false,
  checks:[
   {id:'provider',label:'Authorized payment provider adapter',status:'missing'},
   {id:'verification',label:'Authenticated provider settlement verification',status:'missing'},
   {id:'reconciliation',label:'Provider transaction reconciliation and uniqueness',status:'missing'},
   {id:'ledger',label:'Atomic production wallet ledger and review',status:'missing'},
   {id:'payout',label:'Provider payout integration and reconciliation',status:'missing'},
   {id:'activation',label:'Production activation review',status:'blocked'}
  ]
 } as const;
}
