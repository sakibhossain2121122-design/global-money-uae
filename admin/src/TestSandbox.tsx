import React,{useEffect,useState} from 'react';
type Kind='add'|'send';
type Request={id:string,kind:Kind,amountMinor:number,status:'pending'|'successful'|'rejected',reference:string|null};
type Snapshot={simulationOnly:true,postingEnabled:false,payoutEnabled:false,persistence:'temporary',account:null|{id:string,name:string,balanceMinor:number,requests:Request[]}};
type Api=(path:string,method?:string,body?:unknown)=>Promise<unknown>;
const aed=(amount:number)=>(amount/100).toFixed(2)+' AED';
function isSnapshot(value:unknown):value is Snapshot{
 if(!value||typeof value!=='object')return false;
 const v=value as Snapshot;
 return v.simulationOnly===true&&v.postingEnabled===false&&v.payoutEnabled===false&&v.persistence==='temporary'&&(v.account===null||(typeof v.account?.id==='string'&&v.account.id.startsWith('TEST-ACCOUNT-')&&Array.isArray(v.account.requests)));
}
export default function TestSandbox({api,mode}:{api:Api,mode:'account'|Kind}){
 const [data,setData]=useState<Snapshot|null>(null);
 const [busy,setBusy]=useState(true),[notice,setNotice]=useState(''),[amount,setAmount]=useState('10.00');
 const account=data?.account;
 function accept(value:unknown){if(!isSnapshot(value))throw new Error('Isolated test sandbox unavailable');setData(value);}
 useEffect(()=>{
  let active=true;
  api('admin/test-sandbox').then(v=>{if(active)accept(v);}).catch(e=>{if(active)setNotice(e instanceof Error?e.message:'Test sandbox unavailable');}).finally(()=>{if(active)setBusy(false);});
  return()=>{active=false;};
 },[]);
 async function run(command?:Record<string,unknown>){
  setBusy(true);setNotice('');
  try{
   accept(await api('admin/test-sandbox',command?'POST':'GET',command));
   if(command)setNotice('Test sandbox updated. No real money moved.');
  }catch(e){setNotice(e instanceof Error?e.message:'Test sandbox request failed');}
  finally{setBusy(false);}
 }
 function askReference(row:Request,edit=false){
  if(!account)return;
  const initial=row.reference??('TEST-'+row.kind.toUpperCase()+'-'+row.id.slice(-12).toUpperCase());
  const value=window.prompt('TEST reference only (no real payment ID)',initial);
  if(value===null)return;
  const reference=value.trim().toUpperCase();
  if(!/^TEST-[A-Z0-9-]{3,60}$/.test(reference)){setNotice('Valid TEST reference required');return;}
  if(edit)void run({action:'edit_reference',accountId:account.id,requestId:row.id,expectedReference:row.reference,reference});
  else void run({action:'review',accountId:account.id,requestId:row.id,expectedStatus:'pending',decision:'successful',reference});
 }
 return <div className="sandbox-panel">
  <div className="section-head"><div><h3>Isolated Test Account</h3><p>Simulation only · No real customer, payment, payout, or ledger posting</p></div><button type="button" className="secondary" disabled={busy} onClick={()=>void run()}>Refresh test</button></div>
  <p>Temporary server memory, separate from customer records. Test data expires after two hours of inactivity or a server restart. Not an Android login account.</p>
  {!account?<button type="button" disabled={busy} onClick={()=>void run({action:'create_account'})}>Create Test Account</button>:<>
   <div className="sandbox-balance"><strong>{account.name}</strong><span>Simulated test balance: <strong>{aed(account.balanceMinor)}</strong></span><small>{account.id}</small></div>
   {mode!=='account'&&<>
    <form className="sandbox-request-form" onSubmit={e=>{e.preventDefault();void run({action:'create_request',accountId:account.id,kind:mode,amount});}}>
     <label>Test amount (AED)<input required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} disabled={busy}/></label>
     <button disabled={busy}>Create Test {mode==='add'?'Add Money':'Send Money'} Request</button>
    </form>
    <div className="sandbox-requests">
    {account.requests.filter(r=>r.kind===mode).length===0&&<p>No synthetic requests yet.</p>}
    {account.requests.filter(r=>r.kind===mode).map(row=><article key={row.id} className="sandbox-request">
      <div className="section-head"><strong>{aed(row.amountMinor)}</strong><span>{row.status==='successful'?'Successful (TEST)':row.status==='rejected'?'Rejected (TEST)':'Pending (TEST)'}</span></div>
      <small>{row.id}</small>{row.reference&&<p>Test reference: {row.reference}</p>}
      <div className="sandbox-actions">
       <button type="button" disabled={busy||row.status!=='pending'} onClick={()=>askReference(row)}>Approve (TEST)</button>
       <button type="button" disabled={busy||row.status!=='pending'} onClick={()=>{if(window.confirm('Reject this simulated request?'))void run({action:'review',accountId:account.id,requestId:row.id,expectedStatus:'pending',decision:'rejected'});}}>Reject (TEST)</button>
       <button type="button" className="secondary" disabled={busy||row.status!=='successful'} onClick={()=>askReference(row,true)}>Edit Reference (TEST)</button>
      </div>
     </article>)}
    </div>
   </>}
  </>}
  {notice&&<p role="status">{notice}</p>}
 </div>;
}
