import {useEffect,useRef,useState} from 'react';

type Thread = {
 link:string|null;
 officers:string[];
 events:{id:string;message:string;officer:string;outgoing:boolean;created_at:string}[];
};
type Props = {
 customers:Record<string,unknown>[];
 api:(path:string,method:string,data:unknown)=>Promise<Thread>;
};

export function Premier({customers,api}:Props) {
 const [customer,select]=useState('');
 return <div>
  <label>Customer
   <select value={customer} onChange={e=>select(e.target.value)}>
    <option value="">Choose a customer</option>
    {customers.map(c=><option key={String(c.id)} value={String(c.id)}>{String(c.name)} · {String(c.email)}</option>)}
   </select>
  </label>
  {customer && <Conversation key={customer} id={customer} api={api}/>}
 </div>;
}

function Conversation({id,api}:{id:string;api:Props['api']}) {
 const [thread,setThread]=useState<Thread>();
 const [link,setLink]=useState('');
 const [message,setMessage]=useState('');
 const [officer,setOfficer]=useState('Administrator');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const sequence=useRef(0);
 useEffect(()=>{
  if(busy)return;
  let active=true;
  async function refresh(){
   const current=++sequence.current;
   try {
    const data=await api('admin/premier','POST',{customer:id,action:'view'});
    if(active && current===sequence.current)setThread(data);
   } catch { if(active)setError('Refresh failed. Check your connection.'); }
  }
  void refresh();
  const timer=setInterval(refresh,5000);
  return ()=>{active=false;clearInterval(timer);};
 },[id,busy]);
 async function save(action:'invite'|'chat',url?:string|null){
  sequence.current++;
  setBusy(true);setError('');
  try {
   setThread(await api('admin/premier','POST',action==='chat'
    ?{action,customer:id,message,officer}:{action,customer:id,link:url}));
   if(action==='chat')setMessage('');else setLink('');
  } catch(e){setError(String(e));}finally{setBusy(false);}
 }
 return <>
  {error && <p role="alert">{error}</p>}
  {thread && <>
   <form className="editor" onSubmit={e=>{e.preventDefault();void save('invite',link);}}>
    <h3>Private WhatsApp group</h3>
    <p>{thread.link?'Assigned · ending '+thread.link.slice(-5):'No invitation'}. Reset old links in WhatsApp to invalidate shared copies.</p>
    <input type="url" aria-label="WhatsApp invitation" placeholder="https://chat.whatsapp.com/…" required autoComplete="off" value={link} onChange={e=>setLink(e.target.value)}/>
    <button disabled={busy}>Save invitation</button>
    {thread.link && <button type="button" disabled={busy} onClick={()=>void save('invite',null)}>Remove invitation</button>}
   </form>
   <form className="editor" onSubmit={e=>{e.preventDefault();void save('chat');}}>
    <h3>Live chat</h3>
    <label>Reply as<select value={officer} onChange={e=>setOfficer(e.target.value)}>{thread.officers.map(o=><option key={o}>{o}</option>)}</select></label>
    <input aria-label="Reply" required maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)}/>
    <button disabled={busy||!message.trim()}>Send reply</button>
   </form>
   {thread.events.map(e=><p key={e.id} style={{overflowWrap:'anywhere'}}><strong>{e.outgoing?'Customer → ':''}{e.officer}</strong> · {new Date(e.created_at).toLocaleString()}<br/>{e.message}</p>)}
  </>}
 </>;
}
