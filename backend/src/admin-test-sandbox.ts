import {randomUUID} from 'node:crypto';

type Kind='add'|'send';
type State='pending'|'successful'|'rejected';
type Request={id:string,kind:Kind,amountMinor:number,status:State,reference:string|null};
type Account={id:string,balanceMinor:number,requests:Request[],touched:number};
export class SandboxError extends Error {
 readonly status:number;
 constructor(status:number,message:string){super(message);this.status=status;}
}
const TTL=2*60*60*1000;
const MAX_ACCOUNTS=20,MAX_REQUESTS=100,MAX_REQUEST_MINOR=100000,MAX_BALANCE_MINOR=1000000;
function checkKeys(value:Record<string,unknown>,keys:string[]){
 if(Object.keys(value).some(k=>!keys.includes(k)))throw new SandboxError(400,'Unexpected sandbox field; do not enter personal data');
}
function amountMinor(value:unknown){
 if(typeof value!=='string'||!/^\d{1,4}(\.\d{1,2})?$/.test(value))throw new SandboxError(400,'Enter a test amount with up to two decimals');
 const [whole,decimal='']=value.split('.');
 const amount=Number(whole)*100+Number(decimal.padEnd(2,'0'));
 if(amount<1||amount>MAX_REQUEST_MINOR)throw new SandboxError(400,'Test request must be 0.01–1000.00 AED');
 return amount;
}
function reference(value:unknown){
 if(typeof value!=='string'||!/^TEST-[A-Z0-9-]{3,60}$/.test(value.trim().toUpperCase()))throw new SandboxError(400,'TEST- reference required');
 return value.trim().toUpperCase();
}
/** Process-local simulation only. No customer, wallet, ledger or payout database access. */
export class AdminTestSandbox{
 private accounts=new Map<string,Account>();
 private prune(now:number){
  for(const [key,account] of this.accounts)if(now-account.touched>TTL)this.accounts.delete(key);
 }
 private view(account?:Account){
  return {simulationOnly:true,postingEnabled:false,payoutEnabled:false,persistence:'temporary',
   account:account?{id:account.id,name:'TEST CUSTOMER (SANDBOX)',balanceMinor:account.balanceMinor,requests:account.requests.map(r=>({...r}))}:null};
 }
 run(owner:string,command?:Record<string,unknown>){
  const now=Date.now();this.prune(now);
  let account=this.accounts.get(owner);
  if(!command)return this.view(account);
  const action=command.action;
  if(action==='create_account'){
   checkKeys(command,['action']);
   if(!account){
    if(this.accounts.size>=MAX_ACCOUNTS)throw new SandboxError(503,'Sandbox capacity reached; retry later');
    account={id:'TEST-ACCOUNT-'+randomUUID(),balanceMinor:0,requests:[],touched:now};
    this.accounts.set(owner,account);
   }
   account.touched=now;return this.view(account);
  }
  if(!account)throw new SandboxError(409,'Create a test account first');
  if(command.accountId!==account.id)throw new SandboxError(409,'Test account changed; refresh');
  if(action==='create_request'){
   checkKeys(command,['action','accountId','kind','amount']);
   if(command.kind!=='add'&&command.kind!=='send')throw new SandboxError(400,'Invalid test request type');
   if(account.requests.length>=MAX_REQUESTS)throw new SandboxError(409,'Sandbox request limit reached');
   account.requests.unshift({id:'TEST-REQUEST-'+randomUUID(),kind:command.kind,amountMinor:amountMinor(command.amount),status:'pending',reference:null});
  }else if(action==='review'){
   checkKeys(command,['action','accountId','requestId','expectedStatus','decision','reference']);
   const request=account.requests.find(r=>r.id===command.requestId);
   if(!request)throw new SandboxError(404,'Sandbox request not found');
   if(request.status!=='pending'||command.expectedStatus!=='pending')throw new SandboxError(409,'Pending test request required; refresh');
   if(command.decision==='rejected'){request.status='rejected';}
   else if(command.decision==='successful'){
    const ref=reference(command.reference);
    if(account.requests.some(r=>r.id!==request.id&&r.reference===ref))throw new SandboxError(409,'Duplicate TEST reference');
    const next=account.balanceMinor+(request.kind==='add'?request.amountMinor:-request.amountMinor);
    if(next<0)throw new SandboxError(409,'Insufficient simulated balance');
    if(next>MAX_BALANCE_MINOR)throw new SandboxError(409,'Simulated balance limit exceeded');
    account.balanceMinor=next;request.status='successful';request.reference=ref;
   }else throw new SandboxError(400,'Invalid test decision');
  }else if(action==='edit_reference'){
   checkKeys(command,['action','accountId','requestId','expectedReference','reference']);
   const request=account.requests.find(r=>r.id===command.requestId);
   if(!request)throw new SandboxError(404,'Sandbox request not found');
   if(request.status!=='successful'||request.reference!==command.expectedReference)throw new SandboxError(409,'Successful current test reference required; refresh');
   const ref=reference(command.reference);
   if(account.requests.some(r=>r.id!==request.id&&r.reference===ref))throw new SandboxError(409,'Duplicate TEST reference');
   request.reference=ref;
  }else throw new SandboxError(400,'Unknown sandbox action');
  account.touched=now;return this.view(account);
 }
}
export const adminTestSandbox=new AdminTestSandbox();
