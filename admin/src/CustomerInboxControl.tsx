import React,{useRef,useState} from 'react';
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
type Customer={id:string;name:string;mobile:string};
type Notice={id:string;customer_id:string;message:string;created_at:string;read_at:string|null};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export default function CustomerInboxControl({api}:{api:Api}){
 const [query,setQuery]=useState(''),[results,setResults]=useState<Customer[]>([]),[selected,setSelected]=useState<Customer|null>(null);
 const [message,setMessage]=useState(''),[history,setHistory]=useState<Notice[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const locked=useRef(false);
 async function run(work:()=>Promise<void>){
  if(locked.current)return;
  locked.current=true;setBusy(true);setNotice('');
  try{await work();}catch(e){setNotice(e instanceof Error?e.message:'Request unavailable');}
  finally{locked.current=false;setBusy(false);}
 }
 async function search(){
  setSelected(null);setResults([]);setMessage('');setHistory([]);
  const rows=await api('admin/record-search','POST',{scope:'users',query:query.trim()});
  if(!Array.isArray(rows))throw Error('Invalid customer search response');
  const found=rows.filter(r=>r?.role==='customer'&&r?.status==='active'&&typeof r.id==='string'&&uuid.test(r.id)).map(r=>({id:r.id,name:typeof r.name==='string'?r.name:'Customer',mobile:typeof r.uae_mobile==='string'?'•••• '+r.uae_mobile.slice(-4):'—'}));
  setResults(found);setNotice(found.length+' active customer matches');
 }
 async function refresh(id:string){
  const rows=await api('admin/announcements');
  if(!Array.isArray(rows))throw Error('Inbox history unavailable');
  setHistory(rows.filter(r=>r?.customer_id===id && typeof r.id==='string' && typeof r.message==='string'));
 }
 async function send(){
  if(!selected||!message.trim())return;
  const {id,name,mobile}=selected;
  const body=message.trim();
  if(!window.confirm('Save this preview inbox message for '+name+' ('+mobile+', ID '+id+')? No SMS or push will be sent.'))return;
  let r;
  try{r=await api('admin/announcements','POST',{customer_id:id,message:body,confirm:true});}
  catch{throw Error('Save not confirmed. Refresh history before retrying.');}
  if(r?.inbox_created!==1||r?.push_sent!==false)throw Error('Unexpected result. Refresh history before retrying.');
  setMessage('');
  try{await refresh(id);setNotice('One customer inbox message saved. No SMS or push sent.');}
  catch{setNotice('Message saved. History refresh failed; do not resend.');}
 }
 async function sendTestPush(row:Notice){
  if(!selected||row.customer_id!==selected.id||!uuid.test(row.id))return;
  if(!window.confirm('Send this saved text to the designated staging test phone? It may appear on the lock screen. Confirm it is a generic preview message without names, account information, PIN, OTP, or other private data.'))return;
  try{
   const r=await api('admin/push/test','POST',{customer_id:selected.id,inbox_id:row.id,confirmTest:true,confirmPublicText:true});
   setNotice(r?.status==='accepted_by_fcm'?'Firebase accepted the test. Verify the phone screen; do not retry automatically.':'Test delivery unconfirmed.');
  }catch{setNotice('Test not confirmed. Check test eligibility and feature settings; do not retry automatically.');}
 }
 const safePreview=(message:string)=>!!message.trim()&&message.trim().length<=140&&!/[\p{N}@]|https?:|www\.|[\p{Cc}\p{Cf}]/iu.test(message.trim());
 return <section className="editor">
  <h3>Customer Notification Inbox</h3>
  <p>Send a preview message to one explicitly selected active customer. Inbox saves do not send SMS or push. Optional restricted test push is separate; no broadcast.</p>
  <form onSubmit={e=>{e.preventDefault();void run(search);}}>
   <label>Find customer<input value={query} disabled={busy} maxLength={120} placeholder="Name, mobile or customer ID" onChange={e=>{setQuery(e.target.value);setSelected(null);setResults([]);setHistory([]);setMessage('');}}/></label>
   <button disabled={busy||!query.trim()}>Search customers</button>
  </form>
  <div className="gm265-matches">{results.map(c=><button type="button" className="secondary" disabled={busy} key={c.id} aria-pressed={selected?.id===c.id} onClick={()=>{setSelected(c);setHistory([]);setMessage('');setNotice('');}}><strong>{c.name}</strong><small>{c.mobile} · {c.id.slice(-8)}</small></button>)}</div>
  {selected&&<div className="request-card">
   <h4>{selected.name}</h4><p className="record-id">{selected.id}</p>
   <label>Notification message<textarea maxLength={500} disabled={busy} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Write a preview support notice"/></label>
   <p>{message.length}/500</p>
   <button disabled={busy||!message.trim()} onClick={()=>void run(send)}>Send to selected inbox</button>{' '}
   <button disabled={busy} className="secondary" onClick={()=>void run(()=>refresh(selected.id))}>Refresh history</button>
   <h4>Recent inbox history</h4><small>Selected customer's messages within latest 100 platform records.</small>
   {history.map(r=><div key={r.id}><p>{r.message}</p><small>{r.created_at} · {r.read_at?'Read':'Unread'}</small><div><button type="button" className="secondary" disabled={busy||!safePreview(r.message)} onClick={()=>void run(()=>sendTestPush(r))}>Send saved text to test phone</button></div></div>)}
  </div>}
  <p role="status">{notice}</p>
 </section>;
}
