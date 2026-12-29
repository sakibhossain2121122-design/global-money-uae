import React,{useEffect,useState} from 'react';

type Row=Record<string,any>;
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;

export default function SupportControl(
 {api}:{api:Api}
){
 const [section,setSection]=useState('settings');
 const [cfg,setCfg]=useState<Row|null>(null);
 const [rows,setRows]=useState<Row[]>([]);
 const [messages,setMessages]=useState<Row[]>([]);
 const [chat,setChat]=useState('');
 const [message,setMessage]=useState('');
 const [rule,setRule]=useState<Row>({
  keyword:'',reply:'',language:'en',enabled:false
 });
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');

 async function run(work:()=>Promise<void>){
  setBusy(true);
  setNotice('');
  try{await work();}
  catch(e){
   setNotice(e instanceof Error
    ?e.message:'Request failed');
  }finally{setBusy(false);}
 }

 async function load(value:string){
  setSection(value);
  setRows([]);
  setMessages([]);
  setChat('');
  setCfg(null);

  if(value==='settings'){
   setCfg(await api('admin/support/config'));
  }else{
   const endpoint=value==='inbox'
    ?'conversations':'replies';
   setRows(await api(
    'admin/support/chat/'+endpoint
   ));
  }
 }

 useEffect(()=>{void run(()=>load('settings'));},[]);

 async function openChat(id:string){
  setChat(id);
  setMessages([]);
  setMessages(await api(
   'admin/support/chat/messages?conversation_id='
   +encodeURIComponent(id)
  ));
 }

 const flags=[
  'chatbot_enabled',
  'live_chat_enabled',
  'whatsapp_enabled',
  'hotline_enabled',
  'group_enabled'
 ];

 const channels=[{flag:'whatsapp_enabled',key:'whatsapp_number',label:'WhatsApp number',hint:'International format, for example +880…',pattern:/^\+[1-9][0-9]{6,14}$/},{flag:'hotline_enabled',key:'hotline_number',label:'Hotline number',hint:'International format, for example +971…',pattern:/^\+[1-9][0-9]{6,14}$/},{flag:'group_enabled',key:'group_url',label:'WhatsApp group link',hint:'https://chat.whatsapp.com/…',pattern:/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,100}$/}];
 function settingsError(){
  if(!cfg)return 'Load Support Settings first.';
  for(const channel of channels){
   const value=String(cfg[channel.key]??'').trim();
   if(cfg[channel.flag]===true&&!value)return channel.label+' is required. Enter a valid value or turn off the channel.';
   if(value&&!channel.pattern.test(value))return channel.label+' has an invalid format. Correct or clear it.';
  }
  const welcome=String(cfg.welcome_message??'').trim();
  if(!welcome||welcome.length>500)return 'Welcome message must contain 1–500 characters.';
  return '';
 }
 const validation=section==='settings'&&cfg?settingsError():'';
 return <div className="editor">
 <h3>Support & Chat Control Centre</h3>
 <p>Authorized staging support only.
 Never request passwords, PINs or OTPs.</p>

 <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
 {['settings','inbox','replies'].map(v=>
 <button key={v} disabled={busy}
 onClick={()=>void run(()=>load(v))}>
 {v==='settings'?'Support Settings':
 v==='inbox'?'Live Chat Inbox':'Automatic Replies'}
 </button>)}
 </div>

 {notice&&<p role="status">{notice}</p>}

 {section==='settings'&&cfg&&<>
 {flags.map(key=><label key={key}>
 <input type="checkbox" disabled={busy}
 checked={cfg[key]===true}
 onChange={e=>setCfg({
 ...cfg,[key]:e.target.checked
 })}/>
 {key.replaceAll('_',' ')}
 </label>)}

 {channels.map(channel=><label key={channel.key}>{channel.label}{cfg[channel.flag]===true?' (required)':' (optional)'}
 <input value={cfg[channel.key]??''} disabled={busy} inputMode={channel.key==='group_url'?'url':'tel'} placeholder={channel.hint} aria-invalid={cfg[channel.flag]===true&&!String(cfg[channel.key]??'').trim()} onChange={e=>setCfg({...cfg,[channel.key]:e.target.value})}/>
 <small>{channel.hint}. Turn off the channel if you do not have an authorized contact.</small></label>)}
 <label>Welcome message<input maxLength={500} value={cfg.welcome_message??''} disabled={busy} onChange={e=>setCfg({...cfg,welcome_message:e.target.value})}/></label>
 {validation&&<p className="error" role="alert">{validation}</p>}
 <button disabled={busy||!!validation}
 onClick={()=>void run(async()=>{
 const problem=settingsError();if(problem){setNotice(problem);return;}
 const payload:Row=Object.fromEntries(flags.map(k=>[k,cfg[k]===true]));
 for(const channel of channels)payload[channel.key]=String(cfg[channel.key]??'').trim()||null;
 payload.welcome_message=String(cfg.welcome_message??'').trim();
 setCfg(await api('admin/support/config','PATCH',payload));
 setNotice('Support settings saved');
 })}>Save Support Settings</button>
 </>}

 {section==='inbox'&&<>
 <h3>Customer Conversations</h3>
 {rows.map(r=><div key={r.id}
 style={{padding:12,borderBottom:'1px solid #ddd'}}>
 <p>{r.name} — {r.status}</p>
 <p>{r.uae_mobile}</p>
 <button disabled={busy}
 onClick={()=>void run(()=>openChat(r.id))}>
 Open Chat
 </button>
 </div>)}

 {chat&&<>
 <h3>Conversation</h3>
 <button disabled={busy}
 onClick={()=>void run(()=>openChat(chat))}>
 Refresh Messages
 </button>
 {messages.map(m=><div key={m.id}
 style={{padding:12,borderBottom:'1px solid #ddd',
 overflowWrap:'anywhere'}}>
 <strong>{m.sender_type}</strong>
 <p>{m.message}</p>
 <small>{m.created_at}</small>
 </div>)}
 <label>Support Reply
 <textarea value={message} maxLength={2000}
 onChange={e=>setMessage(e.target.value)}/>
 </label>
 <button disabled={busy||!message.trim()}
 onClick={()=>void run(async()=>{
 await api('admin/support/chat/messages','POST',{
 conversation_id:chat,message:message.trim()
 });
 setMessage('');
 await openChat(chat);
 })}>Send Reply</button>
 </>}
 </>}

 {section==='replies'&&<>
 <h3>Chatbot Automatic Replies</h3>
 <label>Question or keyword
 <input value={rule.keyword} maxLength={200}
 onChange={e=>setRule({
 ...rule,keyword:e.target.value
 })}/>
 </label>
 <label>Automatic answer
 <textarea value={rule.reply} maxLength={2000}
 onChange={e=>setRule({
 ...rule,reply:e.target.value
 })}/>
 </label>
 <label>Language
 <select value={rule.language}
 onChange={e=>setRule({
 ...rule,language:e.target.value
 })}>
 <option value="en">English</option>
 <option value="bn">বাংলা</option>
 </select>
 </label>
 <label>
 <input type="checkbox"
 checked={rule.enabled}
 onChange={e=>setRule({
 ...rule,enabled:e.target.checked
 })}/>Enabled
 </label>

 <button disabled={busy||!rule.keyword.trim()
 ||!rule.reply.trim()}
 onClick={()=>void run(async()=>{
 await api('admin/support/chat/replies',
 rule.id?'PATCH':'POST',rule);
 setRule({keyword:'',reply:'',
 language:'en',enabled:false});
 await load('replies');
 })}>Save Automatic Reply</button>

 {rows.map(r=><div key={r.id}
 style={{padding:12,borderBottom:'1px solid #ddd'}}>
 <strong>{r.keyword}</strong>
 <p>{r.reply}</p>
 <p>{r.enabled?'Enabled':'Disabled'}</p>
 <button disabled={busy} onClick={()=>setRule({
 id:r.id,keyword:r.keyword,reply:r.reply,
 language:r.language,enabled:r.enabled
 })}>Edit</button>
 <button disabled={busy||!r.enabled}
 onClick={()=>void run(async()=>{
 await api('admin/support/chat/replies',
 'DELETE',{id:r.id});
 await load('replies');
 })}>Disable</button>
 </div>)}
 </>}
 </div>;
}
