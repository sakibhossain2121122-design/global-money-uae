import RewardsControl from './RewardsControl';
import TutorialControl from './TutorialControl';
import React, {useMemo, useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
import TestSandbox from './TestSandbox';
import CustomerInboxControl from './CustomerInboxControl';
import SupportControl from './support-chat/SupportControl';
import CommunityControl from './community/CommunityControl';
import SupportTeamControl from './support-chat/SupportTeamControl';
type Row = Record<string, unknown>;
const tabs = ['overview','users','deposit-requests','send-money-requests','balances','sandbox','notifications','support','support-chat','support-team','community','transactions','pricing','payment-methods','payment-accounts','payout-banks','audit','provider-rates','registration','registration-applications','dev/kyc','logos','tutorials'] as const;

const labels: Record<string,string> = {
 notifications:'SMS & Notifications', overview:'Dashboard', users:'Customers',
 support:'Support','support-chat':'Chat Control','support-team':'Private Support Team',community:'UAE Community',
 transactions:'Transactions',
 pricing:'Rates & fees',
 'payment-methods':'Payment methods', 'payment-accounts':'UAE accounts', 'payout-banks':'Bangladesh banks', audit:'Audit trail',
 'provider-rates':'Provider rates', registration:'Registration settings', 'registration-applications':'Registration approval', 'dev/kyc':'Sample KYC', balances:'Wallet balances', logos:'Logo management', tutorials:'Video Tutorial Management',
 'deposit-requests':'Add Money',
 'send-money-requests':'Send Money',sandbox:'Test Lab'
};
type Tab = typeof tabs[number];
function GatewayStatus({api}:{api:(path:string,method?:string,body?:unknown)=>Promise<any>}){
 const [status,setStatus]=useState<{checks:{id:string;label:string;status:string}[]}|null>(null);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 async function refresh(){
  setBusy(true);setStatus(null);setNotice('');
  try{
   const v=await api('admin/gateway-readiness');
   if(v?.mode!=='staging'||v.gatewayConnected!==false||v.realPaymentsEnabled!==false||v.walletPostingEnabled!==false||v.payoutsEnabled!==false||!Array.isArray(v.checks)||!v.checks.every((r:any)=>typeof r.id==='string'&&typeof r.label==='string'&&['missing','blocked'].includes(r.status)))throw Error('Readiness response unavailable');
   setStatus(v);
  }catch{setNotice('Gateway readiness unavailable. Real payments remain disabled; update the paired backend if needed.');}
  finally{setBusy(false);}
 }
 React.useEffect(()=>{void refresh();},[]);
 return <section className="request-card"><div className="section-head"><h3>Payment gateway readiness</h3><button type="button" className="secondary" disabled={busy} onClick={()=>void refresh()}>{busy?'Checking…':'Refresh'}</button></div><p>Existing staging server · real money posting and payout disabled.</p>{notice&&<p role="alert">{notice}</p>}{status&&<><p className="request-note">No provider connected. A customer request or manually entered reference is not proof of payment.</p><dl className="request-meta">{status.checks.map(row=><React.Fragment key={row.id}><dt>{row.label}</dt><dd><span className="request-status pending">{row.status==='missing'?'Not connected / implemented':'Blocked'}</span></dd></React.Fragment>)}</dl></>}</section>;
}
function LiveOverview({api}:{api:(path:string,method?:string,body?:unknown)=>Promise<any>}) {
 const [capacity,setCapacity]=useState('10000');
 const [sample,setSample]=useState('0');
 const [notice,setNotice]=useState('');
 async function saveCapacity(){const n=Number(capacity);if(!Number.isInteger(n)||n<1||n>100000){setNotice('Enter capacity from 1 to 100000');return;}setBusy(true);try{await api('admin/community/config','PATCH',{member_capacity:n});setNotice('Capacity saved');await refresh();}catch(e){setNotice(e instanceof Error?e.message:'Save failed');}finally{setBusy(false);}}

 const [data,setData]=useState<Record<string,number|null>>({});
 const [busy,setBusy]=useState(false);
 const [updated,setUpdated]=useState('');
 async function refresh(){
  setBusy(true);
  const result:Record<string,number|null>={};
  const jobs=[
   ['admin/users', (v:any)=>{if(!Array.isArray(v))throw Error();const c=v.filter(r=>r.role==='customer');return {'Customer records returned':c.length,'Active account records':c.filter(r=>r.status==='active').length,'Other account records':c.filter(r=>r.status!=='active').length};}],
   ['admin/community/activity',(v:any)=>({'Community members':v.total_members,'Recently active (5 min)':v.recently_active,'Community capacity':v.member_capacity})],
   ['admin/support/chat/conversations',(v:any)=>{if(!Array.isArray(v))throw Error();return {'Open / waiting chats returned':v.filter(r=>['open','waiting'].includes(r.status)).length};}],
   ['admin/deposit-requests',(v:any)=>{if(!Array.isArray(v))throw Error();return {'Pending Add Money records':v.filter(r=>['pending','under_review'].includes(r.status)).length};}],
   ['admin/send-money-requests',(v:any)=>{if(!Array.isArray(v))throw Error();return {'Pending Send Money records':v.filter(r=>['pending','under_review'].includes(r.status)).length};}]
  ] as const;
  await Promise.all(jobs.map(async ([path,parse])=>{try{const values=Object.entries(parse(await api(path)));for(const [k,v] of values)result[k]=typeof v==='number'&&Number.isFinite(v)?v:null;}catch{result[path.replace('admin/','')+' unavailable']=null;}}));
  setData(result);if(typeof result['Community capacity']==='number')setCapacity(String(result['Community capacity']));setUpdated(new Date().toLocaleString());setBusy(false);
 }
 React.useEffect(()=>{void refresh();},[]);
 return <div className="editor"><h3>Live Customer Overview</h3><p>Read-only staging statistics. List-based counts cover returned records only, not database totals. Recent community activity is not live online presence.</p><button disabled={busy} onClick={()=>void refresh()}>{busy?'Loading...':'Refresh statistics'}</button><p>{updated?'Last refreshed: '+updated:''}</p><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:12}}>{Object.entries(data).map(([k,v])=><div key={k} style={{border:'1px solid #ddd',borderRadius:8,padding:12}}><small>{k}</small><h2>{v??'Unavailable'}</h2></div>)}</div><h3>Community capacity control</h3><label>Maximum members<input type="number" min={1} max={100000} value={capacity} onChange={e=>setCapacity(e.target.value)}/></label><button disabled={busy} onClick={()=>void saveCapacity()}>Save capacity</button><p role="status">{notice}</p><h3>Sample statistics — admin preview only</h3><p>Illustrative planning number only. Not real customers, not saved to the server, not shown to customers.</p><label>Sample customer count<input type="number" min={0} max={100000} value={sample} onChange={e=>setSample(e.target.value)}/></label><p>Sample customers: {Math.max(0,Math.min(100000,Math.floor(Number(sample)||0))).toLocaleString()}</p></div>;
}

function PushStatus({api}:{api:(path:string,method?:string,body?:unknown)=>Promise<any>}){
 const [status,setStatus]=useState<{eligible_devices:number;registration_enabled:boolean;delivery_enabled:boolean;test_push_configured:boolean}|null>(null);
 const [notice,setNotice]=useState('');
 const [busy,setBusy]=useState(false);
 const [confirmed,setConfirmed]=useState(false);

 async function refresh(){
  setBusy(true);setStatus(null);setNotice('');setConfirmed(false);
  try{
   const v=await api('admin/push/status');
   if(!Number.isSafeInteger(v?.eligible_devices)||v.eligible_devices<0||typeof v.registration_enabled!=='boolean'||v.delivery_enabled!==false||typeof v.test_push_configured!=='boolean')throw new Error('Unexpected status');
   setStatus(v);
  }catch{setNotice('Push status unavailable.');}
  finally{setBusy(false);}
 }

 async function sendTest(){
  if(busy||!confirmed||!status?.registration_enabled||!status.test_push_configured||status.eligible_devices<1)return;
  setBusy(true);setConfirmed(false);setNotice('');
  try{
   const v=await api('admin/push/test','POST',{confirmTest:true});
   setNotice(v?.status==='accepted_by_fcm'
    ?'Accepted by Firebase. Phone delivery not yet verified.'
    :'Test delivery unconfirmed.');
  }catch{
   setNotice('Test unavailable or unconfirmed. Check backend settings before retrying.');
  }finally{setBusy(false);}
 }

 return <div className="editor">
  <h3>Firebase Push Control</h3>
  <p>Restricted staging test. No customer broadcast.</p>
  <button disabled={busy} onClick={()=>void refresh()}>Refresh push status</button>
  {status&&<p>Eligible devices: {status.eligible_devices} · Registration: {status.registration_enabled?'Enabled':'Disabled'} · Firebase test configuration: {status.test_push_configured?'Ready for restricted test':'Unavailable'} · General delivery: Disabled</p>}
  <p>Title: GLOBAL MONEY UAE Preview</p>
  <p>Message: Test notification</p>
  <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> Confirm restricted test notification</label>
  <button disabled={busy||!confirmed||!status?.registration_enabled||!status.test_push_configured||status.eligible_devices<1} onClick={()=>void sendTest()}>{busy?'Processing...':'Send Test Notification'}</button>
  {notice&&<p role="status">{notice}</p>}
 </div>;
}
function NotificationPreview({api}:{api:(path:string,method?:string,body?:unknown)=>Promise<any>}){
 const templates:Record<string,string>={'Service update':'GLOBAL MONEY UAE: Preview service update. Check the app for details.','Rate update':'GLOBAL MONEY UAE: Check the latest indicative rate in your dashboard.','Request status':'GLOBAL MONEY UAE: Check your preview request status in the app.','বাংলা সাপোর্ট':'GLOBAL MONEY UAE: সহায়তার জন্য অ্যাপের Support বিভাগ দেখুন।'};
 const [kind,setKind]=useState('Service update'),[message,setMessage]=useState(templates['Service update']),[channel,setChannel]=useState('SMS'),[notice,setNotice]=useState('');
 const [saved,setSaved]=useState<{id:string;name:string;channel:string;language:string;message:string}[]>([]),[history,setHistory]=useState<{id:string;channel:string;status:string;created_at:string}[]>([]),[busy,setBusy]=useState(false),[language,setLanguage]=useState('en'),[ready,setReady]=useState(false);
 const channels:Record<string,string>={'SMS':'sms','Push notification':'push','In-app notification':'in_app'};
 async function run(work:()=>Promise<void>){setBusy(true);setNotice('');try{await work();}catch(e){setNotice(e instanceof Error?e.message:'Request failed');}finally{setBusy(false);}}
 async function refresh(){setReady(false);const cfg=await api('admin/notifications/config');if(cfg?.preview_only!==true||cfg?.delivery_enabled!==false)throw new Error('Preview configuration unavailable');const [a,b]=await Promise.all([api('admin/notifications/templates'),api('admin/notifications/history')]);if(!Array.isArray(a)||!Array.isArray(b))throw new Error('Unexpected response');setSaved(a.map(t=>({id:String(t.id),name:String(t.name),channel:String(t.channel),language:String(t.language),message:String(t.message)})));setHistory(b.map(h=>({id:String(h.id),channel:String(h.channel),status:String(h.status),created_at:String(h.created_at)})));setReady(true);}
 async function save(){const t=await api('admin/notifications/templates','POST',{channel:channels[channel],language,name:kind,message:message.trim()});await refresh();setNotice('Template saved: '+t.name);}
 async function record(id:string){await api('admin/notifications/preview','POST',{template_id:id});await refresh();setNotice('Preview history saved. No delivery attempted.');}
 return <div className="editor"><h3>SMS &amp; Notification Centre</h3><p>Admin-only preview. Templates and preview history may be stored when connected. No messages are delivered. Do not enter real customer numbers or personal data.</p><label>Channel<select value={channel} onChange={e=>{setChannel(e.target.value);setNotice('');}}><option>SMS</option><option>Push notification</option><option>In-app notification</option></select></label><label>Template<select value={kind} onChange={e=>{setKind(e.target.value);setMessage(templates[e.target.value]);setLanguage(e.target.value==='বাংলা সাপোর্ট'?'bn':'en');setNotice('');}}>{Object.keys(templates).map(k=><option key={k}>{k}</option>)}</select></label><label>Message<textarea rows={5} style={{width:'100%',boxSizing:'border-box',minHeight:110,resize:'vertical'}} maxLength={500} value={message} onChange={e=>{setMessage(e.target.value);setNotice('');}}/></label><p>{message.length}/500 characters</p><button disabled={!message.trim()} onClick={()=>setNotice('Local '+channel+' preview generated. No delivery attempted.')}>Preview notification</button><p role="status">{notice}</p>{notice&&<div style={{whiteSpace:'pre-wrap',border:'1px solid #ddd',padding:12}}>{message}</div>}<h3>Database templates</h3><button disabled={busy} onClick={()=>void run(refresh)}>Connect / Refresh records</button><label>Language<select value={language} onChange={e=>setLanguage(e.target.value)}><option value="en">English</option><option value="bn">বাংলা</option></select></label><button disabled={busy||!ready||!message.trim()} onClick={()=>void run(save)}>Save template</button>{saved.map(t=><div key={t.id}><strong>{t.name}</strong> — {t.channel} / {t.language}<p>{t.message}</p><button disabled={busy||!ready} onClick={()=>void run(()=>record(t.id))}>Record preview</button></div>)}<h3>Delivery controls</h3><p>SMS gateway: Not connected</p><p>Sender ID: Not verified</p><p>Customer consent / opt-out: Not configured</p><p>General push delivery: Disabled. See Firebase Push Control above for restricted test readiness.</p><button disabled>Send notification — unavailable</button><h3>Preview history (not delivery history)</h3>{history.map(h=><p key={h.id}>{h.channel} — {h.status} — {new Date(h.created_at).toLocaleString()}</p>)}<p>No delivery attempted by this preview.</p></div>;
}

function App() {
 const [token,setToken]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState('');
 const [tab,setTab]=useState<Tab>('users'),[rows,setRows]=useState<Row[]>([]),[rate,setRate]=useState(''),[form,setForm]=useState<Record<string,string>>({});
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[from,setFrom]=useState(''),[to,setTo]=useState('');
 const [recordQuery,setRecordQuery]=useState(''),[appliedQuery,setAppliedQuery]=useState('');
 const [sandboxMode,setSandboxMode]=useState<'account'|'add'|'send'>('account');
 async function api(path:string,method='GET',body?:unknown,bearer=token) {
  const response=await fetch('/v1/'+path,{method,headers:{'Content-Type':'application/json',...(bearer?{Authorization:'Bearer '+bearer}:{})},body:body===undefined?undefined:JSON.stringify(body),credentials:'omit',cache:'no-store'});
  if(!response.ok){if(response.status===401){setToken('');setRows([]);}if(path==='admin/test-sandbox'){const detail=await response.json().catch(()=>null);if(typeof detail?.error==='string')throw new Error(detail.error);}throw new Error(response.status===403?'Administrator access required.':'Request failed ('+response.status+').');}
  return response.json();
 }
 async function perform(work:()=>Promise<void>) {setBusy(true);setError('');try{await work();}catch(e){setError(e instanceof Error?e.message:'Request failed');}finally{setBusy(false);}}
 async function load(value:Tab=tab,query=value===tab?appliedQuery:''){setRows([]);setTab(value);setForm({});const searchable=['users','deposit-requests','send-money-requests','balances'].includes(value);const q=searchable?query.trim():'';setRecordQuery(q);setAppliedQuery(q);if(['notifications','overview','sandbox','logos','support-chat','support-team','community','tutorials'].includes(value)||value==='balances'&&!q)return;const data=q?await api('admin/record-search','POST',{scope:value==='balances'?'users':value,query:q}):await api('admin/'+(value==='registration'?'registration-settings':value));if(Array.isArray(data))setRows(data);else if(value==='pricing'&&Array.isArray(data?.rates)&&Array.isArray(data?.fees))setRows([...data.rates,...data.fees]);else throw new Error('Unexpected API response');}
 async function signIn(e:React.FormEvent){e.preventDefault();await perform(async()=>{const secret=password;setPassword('');const session=await api('auth/login','POST',{email,password:secret},'');const user=await api('me','GET',undefined,session.token);if(user.role!=='admin'){await api('auth/logout','POST',{},session.token);throw new Error('Administrator access required.');}const data=await api('admin/users','GET',undefined,session.token);setToken(session.token);setRows(data);setTab('users');setRecordQuery('');setAppliedQuery('');setEmail('');});}

 const requestTab = tab==='deposit-requests' ||
                    tab==='send-money-requests';

 async function reviewRequest(
   row:Row,
   status:string,
   reference?:string
 ) {
   await perform(async()=>{
     if(!requestTab || row.fixture_only!==true || row.test_review_allowed!==true) throw new Error('Restricted test review unavailable');
     await api(tab==='deposit-requests'?'admin/test-deposit-review':'admin/test-send-review','PATCH',{
       id:row.id,
       status,expectedStatus:row.status,
       ...(reference?{transactionReference:reference}:{})
     });
     await load();
   });
 }

 async function editReference(row:Row,reference:string) {
   await perform(async()=>{
     if(!requestTab || row.fixture_only!==true || row.test_review_allowed!==true || row.status!=='successful') throw new Error('Restricted test reference unavailable');
     const endpoint=tab==='deposit-requests'
       ? 'admin/test-deposit-reference'
       : 'admin/test-send-reference';

     await api(endpoint,'PATCH',{
       id:row.id,
       expectedReference:row.transaction_reference??null,
       transactionReference:reference
     });
     await load();
   });
 }

 function askReference(row:Row,edit=false) {
   const value=window.prompt(
     'Enter test TRX ID (TEST- prefix required)',
     String(row.transaction_reference??'TEST-')
   );

   if(value===null)return;

   const reference=value.trim().toUpperCase();

   if(!/^TEST-[A-Z0-9-]{3,60}$/.test(reference)){
     setError('Valid test TRX ID required');
     return;
   }

   if(edit)void editReference(row,reference);
   else void reviewRequest(row,'successful',reference);
 }

 const visibleRows=useMemo(()=>rows.filter(row=>{if(tab!=='transactions')return true;const value=String(row.created_at??row.updated_at??'').slice(0,10);return (!from||!value||value>=from)&&(!to||!value||value<=to);}),[rows,from,to,tab]);
 const allColumns=Array.from(new Set(visibleRows.flatMap(row=>Object.keys(row)))).filter(key=>key!=='test_review_allowed'&&key!=='simulated_balance_minor');
 const priority=requestTab?['customer_name','customer_mobile','amount_aed','status','customer_id','id','payment_method_id','transaction_reference']:tab==='users'?['name','uae_mobile','id','status','role']:[];
 const columns=[...priority.filter(k=>allColumns.includes(k)),...allColumns.filter(k=>!priority.includes(k))];
 return <main><header><span className="mark">GM</span><div><h1>GLOBAL MONEY UAE</h1><p>Administration • Restricted access</p></div><span className="stage">STAGING</span></header>
 <aside role="status">Safety lock: real payments, wallet posting, identity uploads and payouts are disabled. No balances or rates are fabricated.</aside>
 {error&&<p role="alert" className="error">{error}</p>}
 {!token?<form className="login" onSubmit={e=>void signIn(e)}><h2>Sign in</h2><label>Email<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button disabled={busy}>Sign in</button></form>:
 <><nav aria-label="Admin sections"><div className="nav-primary">{tabs.slice(0,6).map(value=><button key={value} disabled={busy} aria-pressed={tab===value} onClick={()=>void perform(()=>load(value))}>{labels[value]}</button>)}</div><details className="nav-more" open={!tabs.slice(0,6).some(value=>value===tab)}><summary>Other administration sections</summary><div className="nav-secondary">{tabs.slice(6).map(value=><button key={value} disabled={busy} aria-pressed={tab===value} onClick={()=>void perform(()=>load(value))}>{labels[value]}</button>)}</div></details><button className="logout secondary" disabled={busy} onClick={()=>void perform(async()=>{await api('auth/logout','POST',{});setToken('');setRows([]);})}>Sign out</button></nav>
 <section><div className="section-head"><div><p className="eyebrow">CONTROL CENTRE</p><h2>{labels[tab]}</h2></div><button className="secondary" disabled={busy} onClick={()=>void perform(()=>load())}>Refresh</button></div>
 {tab==='sandbox'&&<><div className="lab-tabs">{(['account','add','send'] as const).map(mode=><button key={mode} type="button" aria-pressed={sandboxMode===mode} className={sandboxMode===mode?'':'secondary'} onClick={()=>setSandboxMode(mode)}>{mode==='account'?'Test Account':mode==='add'?'Add Money Test':'Send Money Test'}</button>)}</div><TestSandbox api={api} mode={sandboxMode}/></>}
 {(requestTab||tab==='users'||tab==='balances')&&<form className="record-search editor" onSubmit={e=>{e.preventDefault();void perform(()=>load(tab,recordQuery));}}><label>Find {requestTab?'customer request':tab==='balances'?'test wallet':'customer'}<input value={recordQuery} onChange={e=>setRecordQuery(e.target.value)} maxLength={120} placeholder="Customer name, mobile, or ID" disabled={busy}/></label><div><button disabled={busy}>Search</button> <button type="button" className="secondary" disabled={busy} onClick={()=>void perform(()=>load(tab,''))}>Clear</button></div><p role="status">{visibleRows.length} record(s) · up to 100{appliedQuery?' matching search':''}. {requestTab?'Request amount is read-only.':tab==='balances'?'Eligible sample wallets only.':'Customer lookup only.'}</p></form>}
 {tab==='pricing'&&<form className="editor" onSubmit={e=>{e.preventDefault();void perform(async()=>{await api('admin/pricing','PUT',{rate,service:form.service??'send_money',fixed_aed:form.fixed_aed??'0',percent:form.percent??'0',enabled:form.enabled==='true'});await load();});}}><h3>Manual staging configuration</h3><label>AED → BDT rate<input value={rate} required inputMode="decimal" onChange={e=>setRate(e.target.value)}/></label><label>Service<select value={form.service??'send_money'} onChange={e=>setForm({...form,service:e.target.value})}><option value="send_money">Send Money</option><option value="add_money">Add Money</option></select></label>{['fixed_aed','percent'].map(k=><label key={k}>{k.replace('_',' ')}<input value={form[k]??'0'} inputMode="decimal" onChange={e=>setForm({...form,[k]:e.target.value})}/></label>)}<label><input type="checkbox" checked={form.enabled==='true'} onChange={e=>setForm({...form,enabled:String(e.target.checked)})}/>Publish configured staging fee</label><button disabled={busy}>Save rate & fee</button><p>Manual staging quote only. No market rate is invented. No payment executes.</p></form>}
 {['payment-methods','payment-accounts','payout-banks'].includes(tab)&&<form className="editor" onSubmit={e=>{e.preventDefault();void perform(async()=>{
  const payload:Record<string,unknown>={...form};
  if(tab==='payment-methods'){payload.display_order=Number(form.display_order);payload.staging_enabled=form.staging_enabled==='true';}
  else payload.enabled=form.enabled==='true';
  await api('admin/'+tab,form.id?'PATCH':'POST',payload);await load();
 });}}><h3>{form.id?'Edit selected record':tab==='payment-methods'?'Select a method below':'New staging record'}</h3>
 {(tab==='payment-methods'?['id','name','display_order']:tab==='payment-accounts'?['payment_method_id','label','test_reference']:['name','code']).map(k=><label key={k}>{k.replaceAll('_',' ')}<input required value={form[k]??''} disabled={k==='id'||(tab==='payment-methods'&&!form.id)} onChange={e=>setForm({...form,[k]:e.target.value})}/></label>)}
 <label><input type="checkbox" checked={form[tab==='payment-methods'?'staging_enabled':'enabled']==='true'} onChange={e=>setForm({...form,[tab==='payment-methods'?'staging_enabled':'enabled']:String(e.target.checked)})}/>Enable for staging catalogue / synthetic requests</label>
 <button disabled={busy||(tab==='payment-methods'&&!form.id)}>Save staging configuration</button><p>Neutral labels only. UAE references must start TEST-. Never enter real banking credentials. These controls cannot enable real payments.</p></form>}
 {tab==='provider-rates'&&<form className="editor" onSubmit={e=>{e.preventDefault();void perform(async()=>{
  const selected=rows.find(row=>row.provider===form.provider);
  if(!selected)throw new Error('Select a provider first');
  if(selected.logo_url)throw new Error('Existing logo requires explicit asset authorization before editing this provider');
  await api('admin/provider-rates','PUT',{provider:form.provider,rate:form.rate,fee_aed:form.fee_aed,min_aed:form.min_aed,max_aed:form.max_aed,enabled:form.enabled==='true',logo_url:null});
  await load();
 });}}><h3>Provider staging configuration</h3><label>Provider<select required value={form.provider??''} onChange={e=>{const row=rows.find(r=>r.provider===e.target.value);setForm(row?Object.fromEntries(['provider','rate','fee_aed','min_aed','max_aed','enabled'].map(k=>[k,String(row[k]??'')])):{});}}><option value="">Select provider</option>{rows.map(row=><option key={String(row.provider)} value={String(row.provider)}>{String(row.provider)}</option>)}</select></label>{['rate','fee_aed','min_aed','max_aed'].map(k=><label key={k}>{k.replaceAll('_',' ')}<input required disabled={!form.provider} inputMode="decimal" value={form[k]??''} onChange={e=>setForm({...form,[k]:e.target.value})}/></label>)}<label><input type="checkbox" checked={form.enabled==='true'} disabled={!form.provider} onChange={e=>setForm({...form,enabled:String(e.target.checked)})}/>Enable staging quote</label><button disabled={busy||!form.provider}>Save provider configuration</button><p>Manual sample rates only. This does not enable transfers or wallet posting.</p></form>}
 {tab==='transactions'&&<div className="filters"><label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>}
 {tab==='notifications'?<><CustomerInboxControl api={api}/><PushStatus api={api}/><NotificationPreview api={api}/></>:tab==='overview'?<><GatewayStatus api={api}/><LiveOverview api={api}/><RewardsControl api={api}/></>:tab==='tutorials'?<TutorialControl api={api}/>:tab==='community'?<CommunityControl api={api}/>:tab==='support-chat'?<SupportControl api={api}/>:tab==='support-team'?<SupportTeamControl api={api}/>:tab==='registration'?<div className="editor">
<h3>Staging Registration Control</h3>
<p>Authorized test accounts only. Phone ownership and identity remain unverified.</p>
{typeof rows[0]?.enabled==='boolean'?<>
<p>Registration: {rows[0].enabled===true?'OPEN':'CLOSED'}</p>
<button disabled={busy} onClick={()=>void perform(async()=>{
 await api('admin/registration-settings','PATCH',{
 enabled:rows[0].enabled!==true
 });
 await load();
})}>{rows[0].enabled===true?'Close Registration':'Open Staging Registration'}</button>
</>:<p>Registration status unavailable. Refresh before making changes.</p>}
</div>:tab==='registration-applications'?<div className="editor">
<h3>Registration Approval</h3>
<p>Review authorized staging applications only.</p>
{rows.length===0&&<p>No applications returned.</p>}
{rows.map((r,i)=><div key={String(r.id??i)}
style={{padding:12,borderBottom:'1px solid #ddd'}}>
<p>{String(r.name??'—')}</p>
<p>{String(r.mobile??'—')}</p>
<p>Status: {String(r.status??'Unavailable')}</p>
<button disabled={busy||r.status!=='pending'}
onClick={()=>{
if(window.confirm('Confirm independent review of this sample application?'))
void perform(async()=>{
await api('admin/registration-applications','PATCH',{
id:r.id,status:'approved',reviewConfirmed:true
});
await load();
});
}}>Approve Sample Account</button>
<button disabled={busy||r.status!=='pending'}
onClick={()=>{
if(window.confirm('Reject this application?'))
void perform(async()=>{
await api('admin/registration-applications','PATCH',{
id:r.id,status:'rejected'
});
await load();
});
}}>Reject</button>
</div>)}
</div>:tab==='dev/kyc'?<div className="editor">
<h3>Sample KYC Management</h3>
<p>Built-in test fixtures only. No real identity verification.</p>
{rows.length===0&&<p>No sample applications returned.</p>}
{rows.map((r,i)=><div key={String(r.id??i)}
style={{padding:12,borderBottom:'1px solid #ddd'}}>
<p>{String(r.name??'Unavailable')}</p>
<p>Fixture: {String(r.fixture??'Unavailable')}</p>
<p>Status: {String(r.status??'Unavailable')}</p>
{['sample_verified','sample_rejected'].map(status=>
<button key={status}
disabled={busy||r.status!=='sample_under_review'}
onClick={()=>{
if(window.confirm('Confirm sample review only?'))
void perform(async()=>{
await api('admin/dev/kyc','PATCH',{id:r.id,status});
await load();
});
}}>
{status==='sample_verified'?'Approve Sample':'Reject Sample'}
</button>)}
</div>)}
</div>:tab==='sandbox'?null:tab==='balances'?<div className="wallet-results"><p className="wallet-notice">Read-only simulated wallet. Real wallet posting and arbitrary balance edits are disabled. Search using an eligible sample customer ID.</p>{!appliedQuery?<p className="empty">Enter a customer ID to view an eligible test wallet.</p>:visibleRows.length===0?<p className="empty">No matching customer.</p>:visibleRows.map((row,index)=><article className="request-card" key={String(row.id??index)}><h3>{String(row.name??'Customer')}</h3><p className="record-id">{String(row.id??'—')}</p><p className="record-label">Simulated balance</p><strong className="request-amount">{typeof row.simulated_balance_minor==='string'&&/^-?\d+$/.test(row.simulated_balance_minor)?(Number(row.simulated_balance_minor)/100).toFixed(2)+' AED':'Unavailable'}</strong><p>{row.simulated_balance_minor==null?'Not enabled for this account. Eligible synthetic staging account required.':'Simulation only · not spendable'}</p></article>)}</div>:tab==='logos'?<p>Logo uploads are unavailable in the current pilot. Existing catalog records are preserved. Do not upload personal documents or unapproved brand assets.</p>:tab==='users'?<div className="request-list">{visibleRows.length===0?<p className="empty">No matching customers.</p>:visibleRows.map((row,index)=><article className="request-card" key={String(row.id??index)}><div className="request-head"><div><h3>{String(row.name??'Customer')}</h3><p>{String(row.uae_mobile??'—')}</p></div><span className="request-status">{String(row.status??'Unknown')}</span></div><dl className="request-meta"><dt>Customer ID</dt><dd>{String(row.id??'—')}</dd><dt>Role</dt><dd>{String(row.role??'—')}</dd><dt>Email</dt><dd>{String(row.email??'—')}</dd><dt>Customer care</dt><dd>{String(row.customer_care_name??'—')}</dd></dl><div className="request-actions">{row.role==='customer'&&typeof row.id==='string'&&<><button disabled={busy} onClick={()=>void perform(()=>load('deposit-requests',String(row.id)))}>Add Money requests</button><button disabled={busy} onClick={()=>void perform(()=>load('send-money-requests',String(row.id)))}>Send Money requests</button><button className="secondary" disabled={busy} onClick={()=>void perform(()=>load('balances',String(row.id)))}>View test wallet</button><button className="secondary" disabled={busy} onClick={()=>{if(window.confirm('Change this customer status? Account and history will be preserved.'))void perform(async()=>{await api('admin/users','PATCH',{id:row.id,status:row.status==='suspended'?'active':'suspended'});await load();});}}>{row.status==='suspended'?'Reactivate':'Suspend'}</button></>}</div></article>)}</div>:requestTab?<div className="request-list"><div className="request-summary" aria-label="Visible request counts">{[['Showing',visibleRows.length],['Pending',visibleRows.filter(r=>['pending','under_review'].includes(String(r.status))).length],['Successful',visibleRows.filter(r=>r.status==='successful').length],['Rejected',visibleRows.filter(r=>r.status==='rejected').length]].map(([label,count])=><div key={String(label)}><span>{label}</span><strong>{count}</strong></div>)}</div>{visibleRows.length===0?<p className="empty">No matching requests.</p>:visibleRows.map((row,index)=>{const eligible=row.fixture_only===true&&row.test_review_allowed===true;const pending=['pending','under_review'].includes(String(row.status));const successful=row.status==='successful';return <article key={String(row.id??index)} className="request-card"><div className="request-head"><div><h3>{String(row.customer_name??'Unknown customer')}</h3><p>{String(row.customer_mobile??'—')}</p></div><span className={'request-status '+(pending?'pending':successful?'successful':row.status==='rejected'?'rejected':'')}>{successful?'Successful (Staging)':String(row.status??'Unknown')}</span></div><p className="record-label">Original request amount</p><strong className="request-amount">{String(row.amount_aed??'—')} AED</strong><dl className="request-meta"><dt>Customer ID</dt><dd>{String(row.customer_id??'—')}</dd><dt>Request ID</dt><dd>{String(row.id??'—')}</dd><dt>Transaction reference</dt><dd>{String(row.transaction_reference??'—')}</dd><dt>Created</dt><dd>{String(row.created_at??'—')}</dd></dl><div className="request-actions"><button disabled={busy||!eligible||!pending} onClick={()=>{if(window.confirm('Approve this synthetic test request? No real money will move.'))askReference(row);}}>Approve (TEST)</button><button className="reject-action" disabled={busy||!eligible||!pending} onClick={()=>{if(window.confirm('Reject this synthetic test request?'))void reviewRequest(row,'rejected');}}>Reject (TEST)</button><button className="secondary" disabled={busy||!eligible||!successful} onClick={()=>askReference(row,true)}>Edit Reference (TEST)</button>{typeof row.customer_id==='string'&&<button className="secondary" disabled={busy} onClick={()=>void perform(()=>load('balances',String(row.customer_id)))}>View test wallet</button>}</div><p className="request-note">{!eligible?'Review disabled: eligible synthetic staging account required.':pending?'Simulation only · no real payment':successful?'Reference edit only':'Request closed'}</p><details><summary>Additional request details</summary><dl className="request-meta">{Object.entries(row).filter(([k])=>k!=='test_review_allowed'&&!['customer_name','customer_mobile','amount_aed','status','id','customer_id','transaction_reference','created_at'].includes(k)).map(([k,v])=><React.Fragment key={k}><dt>{k.replaceAll('_',' ')}</dt><dd>{v==null?'—':String(v)}</dd></React.Fragment>)}</dl></details></article>})}</div>:visibleRows.length===0?<p className="empty">No records returned by the API.</p>:<div className="table table-wrap"><table><thead><tr>{columns.map(key=><th key={key}>{key.replaceAll('_',' ')}</th>)}{['support','payment-methods','payment-accounts','payout-banks'].includes(tab)&&<th className="actions">Controls</th>}</tr></thead><tbody>{visibleRows.map((row,index)=><tr key={String(row.id??index)}>{columns.map(key=><td key={key}>{row[key]==null?'—':key==='status'&&row[key]==='successful'?'Successful (Staging)':String(row[key])}</td>)}{['payment-methods','payment-accounts','payout-banks'].includes(tab)&&<td><button disabled={busy} onClick={()=>setForm(Object.fromEntries(Object.entries(row).filter(([k])=>['id','name','display_order','staging_enabled','payment_method_id','label','test_reference','enabled','code'].includes(k)).map(([k,v])=>[k,String(v)])))}>Edit</button></td>}{tab==='support'&&<td><button disabled={busy} onClick={()=>{const message=window.prompt('Reply to this customer. Do not include credentials.');if(message)void perform(async()=>{await api('admin/support/'+row.id+'/replies','POST',{message});await load();});}}>Reply</button><select aria-label="Ticket status" value={String(row.status??'open')} disabled={busy} onChange={e=>void perform(async()=>{await api('admin/support','PATCH',{id:row.id,status:e.target.value});await load();})}><option value="open">Open</option><option value="in_progress">In progress</option><option value="closed">Closed</option></select></td>}
 </tr>)}</tbody></table></div>}
 <p className="footnote">Up to 100 recent records per API response. Transaction records are read-only. No real money movement.</p></section></>}
 <footer>Admin sessions are held in memory only. Closing or reloading the page requires signing in again. Staging API: global-money-uae-staging-204.onrender.com</footer></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
