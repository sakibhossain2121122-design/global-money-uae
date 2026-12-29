import React,{useRef,useState} from 'react';
type Api=(path:string,method?:string,body?:unknown)=>Promise<unknown>;
const roles=['administrator','relationship_manager','accounts_officer'] as const;
type Role=typeof roles[number];
const labels:Record<Role,string>={administrator:'Administrator',relationship_manager:'Relationship Manager',accounts_officer:'Accounts Officer'};
type Officer={officer_name:string;whatsapp_number:string;active:boolean};
type Group={invite_url:string;welcome_message:string;active:boolean};
type Customer={id:string;name:string;mobile:string};
const emptyOfficer=():Officer=>({officer_name:'',whatsapp_number:'',active:false});
const emptyTeam=():Record<Role,Officer>=>({administrator:emptyOfficer(),relationship_manager:emptyOfficer(),accounts_officer:emptyOfficer()});
const emptyGroup=():Group=>({invite_url:'',welcome_message:'',active:false});
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const phonePattern=/^\+[1-9][0-9]{7,14}$/;
const invitePattern=/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{10,100}$/;
function record(x:unknown):Record<string,unknown>{if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Unexpected API response');return x as Record<string,unknown>;}
function isRole(x:unknown):x is Role{return typeof x==='string'&&roles.some(r=>r===x);}
function parseSetup(x:unknown,id:string){
 const data=record(x);
 if(data.customer_id!==id||!Array.isArray(data.officers))throw Error('Customer assignment response mismatch');
 const team=emptyTeam(),seen=new Set<Role>();
 for(const item of data.officers){
  const row=record(item),role=row.officer_role;
  if(!isRole(role)||seen.has(role)||typeof row.officer_name!=='string'||!(row.whatsapp_number===null||typeof row.whatsapp_number==='string')||typeof row.active!=='boolean')throw Error('Invalid officer response');
  seen.add(role);team[role]={officer_name:row.officer_name,whatsapp_number:row.whatsapp_number??'',active:row.active};
 }
 let group=emptyGroup();
 if(data.group!==null){
  const g=record(data.group);
  if(!(g.invite_url===null||typeof g.invite_url==='string')||typeof g.welcome_message!=='string'||typeof g.active!=='boolean')throw Error('Invalid group response');
  group={invite_url:g.invite_url??'',welcome_message:g.welcome_message,active:g.active};
 }
 return {team,group};
}
export default function SupportTeamControl({api}:{api:Api}){
 const [query,setQuery]=useState(''),[results,setResults]=useState<Customer[]>([]),[selected,setSelected]=useState<Customer|null>(null);
 const [team,setTeam]=useState(emptyTeam),[group,setGroup]=useState(emptyGroup),[ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const pending=useRef(false);
 async function run(work:()=>Promise<void>){
  if(pending.current)return;
  pending.current=true;setBusy(true);setNotice('');setError('');
  try{await work();}catch(e){setError(e instanceof Error?e.message:'Request failed');}
  finally{pending.current=false;setBusy(false);}
 }
 async function read(id:string){return parseSetup(await api('admin/support/team?customer_id='+encodeURIComponent(id)),id);}
 async function search(){
  const q=query.trim();if(!q)return;
  setReady(false);setSelected(null);setTeam(emptyTeam());setGroup(emptyGroup());setResults([]);
  const data=await api('admin/record-search','POST',{scope:'users',query:q});
  if(!Array.isArray(data))throw Error('Unexpected customer lookup response');
  const matches:Customer[]=[];
  for(const item of data){const row=record(item);if(row.role==='customer'&&typeof row.id==='string'&&idPattern.test(row.id))matches.push({id:row.id,name:typeof row.name==='string'?row.name:'Customer',mobile:typeof row.uae_mobile==='string'?'•••• '+row.uae_mobile.slice(-4):'—'});}
  setResults(matches);setNotice(matches.length+' matching customer records');
 }
 async function select(customer:Customer){
  setReady(false);setSelected(customer);setTeam(emptyTeam());setGroup(emptyGroup());
  const setup=await read(customer.id);setTeam(setup.team);setGroup(setup.group);setReady(true);
 }
 function editOfficer(role:Role,change:Partial<Officer>){setTeam(prev=>({...prev,[role]:{...prev[role],...change}}));}
 async function saveOfficer(role:Role){
  if(!selected||!ready)return;
  const id=selected.id,form=team[role],name=form.officer_name.trim(),phone=form.whatsapp_number.trim();
  if(!name||name.length>100)throw Error('Officer name required');
  if((phone&&!phonePattern.test(phone))||(!phone&&form.active))throw Error('Enter a valid international WhatsApp number for an active officer');
  if(form.active&&roles.some(r=>r!==role&&team[r].active&&team[r].whatsapp_number.trim()===phone))throw Error('Use a separate WhatsApp number for each active officer');
  await api('admin/support/team','PATCH',{customer_id:id,kind:'officer',officer_role:role,officer_name:name,whatsapp_number:phone||null,active:form.active});
  try{const setup=await read(id);setTeam(prev=>({...prev,[role]:setup.team[role]}));setNotice(labels[role]+' saved and verified.');}
  catch{setReady(false);throw Error('Save accepted; reload customer before making more changes.');}
 }
 async function saveGroup(){
  if(!selected||!ready)return;
  const id=selected.id,url=group.invite_url.trim(),welcome=group.welcome_message.trim();
  if((url&&!invitePattern.test(url))||(!url&&group.active))throw Error('Use a valid WhatsApp group invitation link');
  if(welcome.length>1000)throw Error('Welcome message too long');
  await api('admin/support/team','PATCH',{customer_id:id,kind:'group',invite_url:url||null,welcome_message:welcome,active:group.active});
  try{const setup=await read(id);setGroup(setup.group);setNotice('Private group assignment saved and verified.');}
  catch{setReady(false);throw Error('Save accepted; reload customer before making more changes.');}
 }
 return <section className="editor gm265-team">
  <h3>Private Customer Support Team</h3>
  <p>Assign three support contacts and a dedicated WhatsApp invitation per customer. Preview only; this does not create WhatsApp groups or send messages.</p>
  <form onSubmit={e=>{e.preventDefault();void run(search);}}>
   <label>Find customer<input value={query} maxLength={120} placeholder="Name, mobile or customer ID" disabled={busy} onChange={e=>setQuery(e.target.value)}/></label>
   <button disabled={busy||!query.trim()}>Search customers</button>
  </form>
  {results.length>0&&<div className="gm265-matches">{results.map(customer=><button type="button" className="secondary" key={customer.id} disabled={busy} aria-pressed={selected?.id===customer.id} onClick={()=>void run(()=>select(customer))}><strong>{customer.name}</strong><small>{customer.mobile} · {customer.id.slice(-8)}</small></button>)}</div>}
  {selected&&<div className="request-card"><strong>{selected.name}</strong><p className="record-id">{selected.id}</p><button className="secondary" type="button" disabled={busy} onClick={()=>void run(()=>select(selected))}>Reload customer</button></div>}
  {ready&&selected&&<>
   <div className="gm265-officers">{roles.map(role=><form className="request-card" key={role} onSubmit={e=>{e.preventDefault();void run(()=>saveOfficer(role));}}>
    <h4>{labels[role]}</h4>
    <label>Officer name<input required maxLength={100} disabled={busy} value={team[role].officer_name} onChange={e=>editOfficer(role,{officer_name:e.target.value})}/></label>
    <label>WhatsApp number<input type="tel" maxLength={16} placeholder="+971…" disabled={busy} value={team[role].whatsapp_number} onChange={e=>editOfficer(role,{whatsapp_number:e.target.value})}/></label>
    <label><input type="checkbox" checked={team[role].active} disabled={busy} onChange={e=>editOfficer(role,{active:e.target.checked})}/> Active assignment</label>
    <button disabled={busy}>Save officer</button>
   </form>)}</div>
   <form className="request-card" onSubmit={e=>{e.preventDefault();void run(saveGroup);}}>
    <h4>Customer private WhatsApp group</h4>
    <label>Invitation link<input type="url" maxLength={200} disabled={busy} value={group.invite_url} onChange={e=>setGroup({...group,invite_url:e.target.value})} placeholder="https://chat.whatsapp.com/…"/></label>
    <label>Welcome message<textarea maxLength={1000} rows={3} disabled={busy} value={group.welcome_message} onChange={e=>setGroup({...group,welcome_message:e.target.value})}/></label>
    <label><input type="checkbox" disabled={busy} checked={group.active} onChange={e=>setGroup({...group,active:e.target.checked})}/> Show invitation when three active contacts are saved</label>
    <p>Use a different group per customer with participant approval in WhatsApp. Reset an old link in WhatsApp before sharing it again. Never request PINs, OTPs, card numbers or identity documents in WhatsApp.</p>
    <button disabled={busy}>Save group assignment</button>
   </form>
  </>}
  {busy&&<p role="status">Working…</p>}{notice&&<p role="status">{notice}</p>}{error&&<p className="error" role="alert">{error}</p>}
 </section>;
}
