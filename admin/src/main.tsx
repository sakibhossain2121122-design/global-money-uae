import React, {useMemo, useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
type Row = Record<string, unknown>;
const tabs = ['users','support','transactions','pricing','payment-methods','payment-accounts','payout-banks','deposit-requests','send-money-requests','audit','provider-rates','registration','balances','logos'] as const;

const labels: Record<string,string> = {
 users:'Customers',
 support:'Support',
 transactions:'Transactions',
 pricing:'Rates & fees',
 'payment-methods':'Payment methods', 'payment-accounts':'UAE accounts', 'payout-banks':'Bangladesh banks', audit:'Audit trail',
 'provider-rates':'Provider rates', registration:'Registration settings', balances:'Wallet balances', logos:'Logo management',
 'deposit-requests':'Add Money',
 'send-money-requests':'Send Money'
};
type Tab = typeof tabs[number];
function App() {
 const [token,setToken]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState('');
 const [tab,setTab]=useState<Tab>('users'),[rows,setRows]=useState<Row[]>([]),[rate,setRate]=useState(''),[form,setForm]=useState<Record<string,string>>({});
 const [receipt,setReceipt]=useState<{id:string,src:string}|null>(null);
 const [manualRate,setManualRate]=useState('');
 const [logoFile,setLogoFile]=useState<File|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[from,setFrom]=useState(''),[to,setTo]=useState('');
 async function api(path:string,method='GET',body?:unknown,bearer=token) {
  const response=await fetch('/v1/'+path,{method,headers:{'Content-Type':'application/json',...(bearer?{Authorization:'Bearer '+bearer}:{})},body:body===undefined?undefined:JSON.stringify(body),credentials:'omit',cache:'no-store'});
  if(!response.ok){if(response.status===401){setToken('');setRows([]);setReceipt(null);}throw new Error(response.status===403?'Administrator access required.':'Request failed ('+response.status+').');}
  return response.json();
 }
 async function perform(work:()=>Promise<void>) {setBusy(true);setError('');try{await work();}catch(e){setError(e instanceof Error?e.message:'Request failed');}finally{setBusy(false);}}
 async function load(value:Tab=tab){setReceipt(null);setRows([]);setTab(value);setForm({});setLogoFile(null);if(['registration','balances'].includes(value))return;const data=await api('admin/'+value);if(Array.isArray(data))setRows(data);else if(value==='pricing'&&Array.isArray(data?.rates)&&Array.isArray(data?.fees))setRows([...data.rates,...data.fees]);else throw new Error('Unexpected API response');}
 async function signIn(e:React.FormEvent){e.preventDefault();await perform(async()=>{const secret=password;setPassword('');const session=await api('auth/login','POST',{email,password:secret},'');const user=await api('me','GET',undefined,session.token);if(user.role!=='admin'){await api('auth/logout','POST',{},session.token);throw new Error('Administrator access required.');}const data=await api('admin/users','GET',undefined,session.token);setToken(session.token);setRows(data);setTab('users');setEmail('');});}

 const requestTab = tab==='deposit-requests' ||
                    tab==='send-money-requests';

 async function reviewRequest(
   row:Row,
   status:string,
   reference?:string
 ) {
   await perform(async()=>{
     await api('admin/'+tab,'PATCH',{
       id:row.id,
       status,expectedStatus:row.status,
       ...(reference?{transactionReference:reference}:{})
     });
     await load();
   });
 }

 async function editReference(row:Row,reference:string) {
   await perform(async()=>{
     const endpoint=tab==='deposit-requests'
       ? 'admin/deposit-reference'
       : 'admin/send-money-reference';

     await api(endpoint,'PATCH',{
       id:row.id,
       transactionReference:reference
     });
     await load();
   });
 }

 async function viewReceipt(row:Row) {
   setReceipt(null);
   await perform(async()=>{
     const data=await api('admin/sample-receipt','POST',{id:row.id});
     if(data.sampleOnly!==true || typeof data.image!=='string' || !data.image) throw new Error('Sample receipt unavailable');
     const image=data.image.replace(/\s/g,'');
     if(!image || image.length>4*Math.ceil(5*1024*1024/3) || !/^[A-Za-z0-9+/]+={0,2}$/.test(image) || image.length%4!==0) throw new Error('Invalid sample receipt encoding');
     const mime=String(data.sample_receipt_mime);
     if(!['image/png','image/jpeg','image/webp'].includes(mime)) throw new Error('Invalid receipt format');
     setReceipt({id:String(row.id),src:'data:'+mime+';base64,'+image});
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
 const columns=Array.from(new Set(visibleRows.flatMap(row=>Object.keys(row))));
 return <main><header><span className="mark">GM</span><div><h1>GLOBAL MONEY UAE</h1><p>Administration • Restricted access</p></div><span className="stage">STAGING</span></header>
 <aside role="status">Safety lock: real payments, wallet posting, identity uploads and payouts are disabled. No balances or rates are fabricated.</aside>
 {error&&<p role="alert" className="error">{error}</p>}
 {!token?<form className="login" onSubmit={e=>void signIn(e)}><h2>Sign in</h2><label>Email<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button disabled={busy}>Sign in</button></form>:
 <><nav aria-label="Admin sections">{tabs.map(value=><button key={value} disabled={busy} aria-pressed={tab===value} onClick={()=>void perform(()=>load(value))}>{labels[value]}</button>)}<button className="logout" disabled={busy} onClick={()=>void perform(async()=>{await api('auth/logout','POST',{});setToken('');setRows([]);setReceipt(null);})}>Sign out</button></nav>
 <section><div className="section-head"><div><p className="eyebrow">CONTROL CENTRE</p><h2>{labels[tab]}</h2></div><button className="secondary" disabled={busy} onClick={()=>void perform(()=>load())}>Refresh</button></div>
 {tab==='pricing'&&<form className="editor" onSubmit={e=>{e.preventDefault();void perform(async()=>{await api('admin/rates','PUT',{value:manualRate});setManualRate('');await load();});}}><h3>Change AED → BDT rate only</h3><p>Current configured rate: {String(rows.find(r=>r.pair==='AED/BDT')?.value??'Not configured')}. Manual staging quote, not a live market rate.</p><label>New rate<input required inputMode="decimal" value={manualRate} onChange={e=>setManualRate(e.target.value)}/></label><button disabled={busy||!manualRate}>Save exchange rate only</button><p>Does not change service fees or authorize payments.</p></form>}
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
 {tab==='payout-banks'&&<div className="editor"><h3>Recovered legacy bank configuration</h3><p>Islami Bank was present in the previous staging database. Its old schema had no bank code. Import as a disabled directory entry using the new internal code ISLAMI_BANK; no payout account or transfer is created.</p><button disabled={busy||rows.some(r=>r.code==='ISLAMI_BANK'||String(r.name).trim().toLowerCase()==='islami bank')} onClick={()=>void perform(async()=>{const existing=await api('admin/payout-banks');if(!Array.isArray(existing))throw new Error('Unable to verify current records');if(existing.some((r:Row)=>r.code==='ISLAMI_BANK'||String(r.name).trim().toLowerCase()==='islami bank'))throw new Error('Bank already exists');await api('admin/payout-banks','POST',{name:'Islami Bank',code:'ISLAMI_BANK',enabled:false});await load();})}>Restore legacy bank (disabled)</button></div>}
 {tab==='pricing'&&<p>Recovered historical AED/BDT rate: 36.10, 24 Nov 2026. For reference only, not a current market rate. Existing rate configuration has not been overwritten.</p>}
 {tab==='payment-accounts'&&<p>One legacy UAE account exists in the prior staging database. Its payment details are not imported into the sample catalogue. Use authorized TEST references only.</p>}
 {tab==='logos'&&<form className="editor" onSubmit={e=>{e.preventDefault();void perform(async()=>{if(!logoFile||logoFile.size>1048576||!['image/png','image/jpeg','image/webp'].includes(logoFile.type)||form.authorized!=='true')throw new Error('Authorized PNG, JPEG or WebP up to 1 MB required');const image=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error('Unable to read image'));reader.onload=()=>resolve(String(reader.result).split(',')[1]??'');reader.readAsDataURL(logoFile);});await api('admin/logos','POST',{category:form.category??'bd',catalog_key:form.catalog_key,image,authorized:true});await load();});}}><h3>Authorized catalogue logo</h3><label>Category<select value={form.category??'bd'} onChange={e=>setForm({...form,category:e.target.value,catalog_key:''})}><option value="bd">Bangladesh</option><option value="uae">UAE</option></select></label><label>Catalogue key<input list="catalogue-keys" required maxLength={80} value={form.catalog_key??''} onChange={e=>setForm({...form,catalog_key:e.target.value})}/></label><datalist id="catalogue-keys">{((form.category??'bd')==='bd'?['bKash','Nagad','Rocket','Upay','Bank','Islami Bank']:['botim_money','e_money','adcb','emirates_nbd','adib','additional_bank']).map(key=><option key={key} value={key}/>)}</datalist><label>Logo file<input type="file" required accept="image/png,image/jpeg,image/webp" onChange={e=>setLogoFile(e.target.files?.[0]??null)}/></label><label><input type="checkbox" required checked={form.authorized==='true'} onChange={e=>setForm({...form,authorized:String(e.target.checked)})}/>I have authorization to use this logo; no personal documents.</label><button disabled={busy||!logoFile||form.authorized!=='true'}>Upload authorized logo</button><p>Private staging only. Logo does not imply partnership. Existing logos are not deleted.</p></form>}
 {tab==='transactions'&&<div className="filters"><label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>}
 {tab==='registration'?<p>Public registration is not enabled. Current access is invitation-only. UAE-only open enrollment and optional real OTP require a separately tested backend. Target: UAE +971 only, no total account cap, OTP off until a provider is integrated. No reset or hard-delete control is provided.</p>:tab==='balances'?<p>Wallet posting and balance adjustments are disabled. Existing ledger records are preserved. No balance is fabricated.</p>:tab==='logos'?<div>{rows.length===0?<p>No catalogue logos returned by the API.</p>:rows.map(row=><div key={String(row.category)+':'+String(row.catalog_key)} className="editor"><strong>{String(row.category)} · {String(row.catalog_key)}</strong>{typeof row.image==='string'&&['image/png','image/jpeg','image/webp'].includes(String(row.mime_type))&&<img alt="Catalogue logo" style={{maxWidth:100,maxHeight:80,objectFit:'contain'}} src={'data:'+String(row.mime_type)+';base64,'+row.image}/>}<p>{row.enabled===true?'Enabled':'Disabled'}</p><button disabled={busy} onClick={()=>void perform(async()=>{await api('admin/logos','PATCH',{category:row.category,catalog_key:row.catalog_key,enabled:row.enabled!==true});await load();})}>{row.enabled===true?'Disable':'Enable'}</button></div>)}</div>:visibleRows.length===0?<p className="empty">No records returned by the API.</p>:<div className="table table-wrap"><table><thead><tr>{columns.map(key=><th key={key}>{key.replaceAll('_',' ')}</th>)}{(['users','support','payment-methods','payment-accounts','payout-banks'].includes(tab)||requestTab)&&<th className="actions">Controls</th>}</tr></thead><tbody>{visibleRows.map((row,index)=><tr key={String(row.id??index)}>{columns.map(key=><td key={key}>{row[key]==null?'—':key==='status'&&row[key]==='successful'?'Successful (Staging)':String(row[key])}</td>)}{tab==='users'&&<td><button className="small" disabled={busy||row.id===undefined||row.role!=='customer'} onClick={()=>{if(window.confirm('Change this customer status? Account and history will be preserved.'))void perform(async()=>{await api('admin/users','PATCH',{id:row.id,status:row.status==='suspended'?'active':'suspended'});await load();});}}>{row.status==='suspended'?'Reactivate':'Suspend'}</button></td>}{['payment-methods','payment-accounts','payout-banks'].includes(tab)&&<td><button disabled={busy} onClick={()=>setForm(Object.fromEntries(Object.entries(row).filter(([k])=>['id','name','display_order','staging_enabled','payment_method_id','label','test_reference','enabled','code'].includes(k)).map(([k,v])=>[k,String(v)])))}>Edit</button></td>}{tab==='support'&&<td><button disabled={busy} onClick={()=>{const message=window.prompt('Reply to this customer. Do not include credentials.');if(message)void perform(async()=>{await api('admin/support/'+row.id+'/replies','POST',{message});await load();});}}>Reply</button><select aria-label="Ticket status" value={String(row.status??'open')} disabled={busy} onChange={e=>void perform(async()=>{await api('admin/support','PATCH',{id:row.id,status:e.target.value});await load();})}><option value="open">Open</option><option value="in_progress">In progress</option><option value="closed">Closed</option></select></td>}
 {requestTab&&<td className="actions">
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{tab==='deposit-requests'&&row.fixture_only===true&&<button disabled={busy} onClick={()=>void viewReceipt(row)}>View Receipt</button>}<span>Review actions unavailable in private pilot.</span>
   {false&&['pending','under_review'].includes(String(row.status))&&<>
     <button disabled={busy}
       onClick={()=>askReference(row)}>
       Successful (Staging)
     </button>
     <button disabled={busy}
       onClick={()=>{
         if(window.confirm('Reject this test request?'))
           void reviewRequest(row,'rejected');
       }}>
       Reject
     </button>
   </>}
   {false&&row.status==='successful'&&
     <button disabled={busy}
       onClick={()=>askReference(row,true)}>
       Edit TRX ID
     </button>
   }
   </div>
 </td>}</tr>)}</tbody></table></div>}
 <p className="footnote">Up to 100 recent records per API response. Transaction records are read-only. No real money movement.</p></section></>}
 {token&&tab==='deposit-requests'&&receipt&&<div role="dialog" aria-modal="true" aria-label="Uploaded receipt" style={{position:'fixed',inset:0,zIndex:9999,background:'rgba(0,0,0,.85)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}><div style={{background:'#fff',color:'#111',padding:16,borderRadius:12,maxWidth:650,width:'100%',maxHeight:'95vh',overflow:'auto'}}><h2>Uploaded Receipt</h2><p>Staging - Sample Only</p><p>Request: {receipt.id}</p><img src={receipt.src} alt="Uploaded sample receipt" onError={()=>{setReceipt(null);setError('Sample receipt image could not be displayed');}} style={{width:'100%',maxHeight:'65vh',objectFit:'contain'}}/><button onClick={()=>setReceipt(null)}>Close Receipt</button></div></div>}
 <footer>Admin sessions are held in memory only. Closing or reloading the page requires signing in again. Staging API: global-money-uae-staging-204.onrender.com</footer></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
