import React,{useState} from 'react';

type Row=Record<string,any>;
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;

export default function CommunityControl(
 {api}:{api:Api}
){
 const [section,setSection]=useState('settings');
 const [reportCfg,setReportCfg]=useState<Row|null>(null);
 const [reports,setReports]=useState<Row[]>([]);
 const [cfg,setCfg]=useState<Row|null>(null);
 const [rows,setRows]=useState<Row[]>([]);
 const [busy,setBusy]=useState(false);
 const [activity,setActivity]=useState<Row|null>(null);
 const [notice,setNotice]=useState('');
 const [message,setMessage]=useState('');
 const [language,setLanguage]=useState('en');
 const [memberId,setMemberId]=useState('');
 const [blocked,setBlocked]=useState(false);
 const [muted,setMuted]=useState(false);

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
  setCfg(null);
  setRows([]);

  if(value==='settings'){
   setCfg(await api('admin/community/config'));
  }else if(value==='reports'){
   setReportCfg(null);
   setReports([]);
   setReportCfg(await api('admin/community/report-settings'));
   setReports(await api('admin/community/reports'));
  }else if(value==='members'){
   setRows(await api('admin/community/members'));
  }else{
   setRows(await api('admin/community/messages'));
  }
 }

 const flags=['enabled','customer_posting','auto_join','show_activity'];

 const fields=[
  'name_en','name_bn',
  'welcome_en','welcome_bn'
 ];

 return <div className="editor">
 <h3>🇦🇪 UAE Premier Community</h3>
 <p>GLOBAL MONEY UAE — Community Control Centre</p>

 <div style={{
  display:'flex',
  flexWrap:'wrap',
  gap:8
 }}>
 {[
  ['settings','Community Settings'],
  ['messages','Message Moderation'],
  ['announcements','Admin Announcements'],
  ['members','Customer Control'],
  ['reports','Daily Reports']
 ].map(([key,label])=>
  <button key={key} disabled={busy}
   onClick={()=>void run(()=>load(key))}>
   {label}
  </button>
 )}
 </div>

 {busy&&<p>Loading...</p>}
 {notice&&<p role="status">{notice}</p>}

 {section==='reports'&&reportCfg&&<>
 <h3>Daily Community Report Control</h3>

 <label>
  <input type="checkbox"
   disabled={busy}
   checked={reportCfg.daily_report_enabled===true}
   onChange={e=>setReportCfg({
    ...reportCfg,
    daily_report_enabled:e.target.checked
   })}/>
  Enable Automatic Daily Reports
 </label>

 <label>
  <input type="checkbox"
   disabled={busy}
   checked={reportCfg.publish_to_community===true}
   onChange={e=>setReportCfg({
    ...reportCfg,
    publish_to_community:e.target.checked
   })}/>
  Publish to Customer Community
 </label>

 <label>Report Hour (UAE Time, 0-23)
  <input type="number"
   min={0} max={23} step={1}
   disabled={busy}
   value={reportCfg.report_hour??22}
   onChange={e=>setReportCfg({
    ...reportCfg,
    report_hour:Number(e.target.value)
   })}/>
 </label>

 <button disabled={busy}
  onClick={()=>void run(async()=>{
   await api('admin/community/report-settings','PATCH',{
    daily_report_enabled:reportCfg.daily_report_enabled,
    publish_to_community:reportCfg.publish_to_community,
    report_hour:reportCfg.report_hour
   });
   await load('reports');
   setNotice('Report settings saved');
  })}>Save Report Settings</button>

 <button disabled={busy}
  onClick={()=>void run(()=>load('reports'))}>
  Refresh Reports
 </button>

 <h3>30-Day Report History</h3>

 {reports.length===0&&<p>No generated reports yet.</p>}

 {reports.map(r=><div
  key={r.report_date}
  style={{padding:12,borderBottom:'1px solid #ddd'}}>
  <strong>{new Date(r.report_date).toLocaleDateString(
   'en-GB',{timeZone:'Asia/Dubai'}
  )}</strong>
  <p>Capacity: {r.member_capacity}</p>
  <p>Total Members: {r.total_members}</p>
  <p>Active Customers: {r.active_members}</p>
  <p>Inactive Customers: {r.inactive_members}</p>
  <p>New Members: {r.new_members}</p>
  <p>{r.published_at?'Published':'Not published'}</p>
 </div>)}

 <small>Reports show actual community activity snapshots.</small>
 </>}

 {section==='settings'&&cfg&&<>
 <h3>Community Settings</h3>

 <button disabled={busy}
  onClick={()=>void run(async()=>{
   setActivity(null);
   setActivity(await api('admin/community/activity'));
  })}>Refresh Community Activity</button>

 {activity&&<div>
  <p>Registered Community Members: {activity.total_members}</p>
  <p>Recently Active: {activity.recently_active}</p>
  <p>Activity Window: {activity.activity_window_minutes} minutes</p>
  <p>Maximum Capacity: {activity.member_capacity}</p>
 </div>}


 {flags.map(key=><label key={key}>
  <input type="checkbox"
   disabled={busy}
   checked={cfg[key]===true}
   onChange={e=>setCfg({
    ...cfg,[key]:e.target.checked
   })}/>
  {key==='enabled'
   ?'Enable UAE Community'
   :key==='auto_join'
   ?'Automatic Member Joining'
   :key==='show_activity'
   ?'Show Recent Activity to Customers'
   :'Allow Customer Messages'}
 </label>)}


 <label>Maximum Community Members
  <input type="number"
   min={1}
   max={100000}
   disabled={busy}
   value={cfg.member_capacity??10000}
   onChange={e=>setCfg({
    ...cfg,member_capacity:Number(e.target.value)
   })}/>
 </label>

 <p>Customer message moderation is mandatory.</p>


 {fields.map(key=><label key={key}>
  {key.replaceAll('_',' ')}
  <input value={cfg[key]??''}
   disabled={busy}
   maxLength={500}
   onChange={e=>setCfg({
    ...cfg,[key]:e.target.value
   })}/>
 </label>)}

 <button disabled={busy}
 onClick={()=>void run(async()=>{
  const payload=Object.fromEntries(
   [...flags,...fields,'member_capacity'].map(
    key=>[key,cfg[key]]
   )
  );

  await api(
   'admin/community/config',
   'PATCH',payload
  );

  await load('settings');
  setNotice('Community settings saved');
 })}>Save Community Settings</button>
 </>}

 {section==='messages'&&<>
 <h3>Customer Message Moderation</h3>

 <button disabled={busy}
 onClick={()=>void run(()=>load('messages'))}>
 Refresh Messages
 </button>

 {rows.map(r=><div key={r.id}
 style={{
  padding:12,
  borderBottom:'1px solid #ddd',
  overflowWrap:'anywhere'
 }}>
  <strong>{r.sender_type}</strong>
  <p>{r.message}</p>
  <small>
   {r.language==='bn'?'বাংলা':'English'}
   {' — '}{r.status}
  </small>
  <div style={{
   display:'flex',
   flexWrap:'wrap',
   gap:8,
   marginTop:8
  }}>
  {[
   ['published','Approve'],
   ['rejected','Reject'],
   ['hidden','Hide']
  ].map(([status,label])=>
   <button key={status}
    disabled={busy||r.status===status}
    onClick={()=>void run(async()=>{
     await api(
      'admin/community/messages',
      'PATCH',{id:r.id,status}
     );
     await load('messages');
    })}>
    {label}
   </button>
  )}
  </div>
 </div>)}
 </>}

 {section==='announcements'&&<>
 <h3>Official Admin Announcement</h3>

 <label>Language
  <select value={language}
   disabled={busy}
   onChange={e=>setLanguage(e.target.value)}>
   <option value="en">English</option>
   <option value="bn">বাংলা</option>
  </select>
 </label>

 <label>Announcement
  <textarea
   value={message}
   maxLength={2000}
   disabled={busy}
   onChange={e=>setMessage(e.target.value)}/>
 </label>

 <button disabled={busy||!message.trim()}
 onClick={()=>void run(async()=>{
  await api('admin/community/messages','POST',{
   message:message.trim(),
   language,
   announcement:true
  });
  setMessage('');
  await load('announcements');
  setNotice('Announcement published');
 })}>Publish Announcement</button>

 {rows.filter(r=>r.announcement).map(r=>
  <div key={r.id} style={{padding:12}}>
   <strong>Official Announcement</strong>
   <p>{r.message}</p>
   <small>{r.status}</small>
   <button disabled={busy||r.status==='hidden'}
    onClick={()=>void run(async()=>{
     await api(
      'admin/community/messages',
      'PATCH',{id:r.id,status:'hidden'}
     );
     await load('announcements');
    })}>Hide Announcement</button>
  </div>
 )}
 </>}

 {section==='members'&&<>
 <h3>UAE Customer Control</h3>

 <label>Customer Account ID
  <input value={memberId}
   disabled={busy}
   onChange={e=>setMemberId(e.target.value)}/>
 </label>

 <label>
  <input type="checkbox"
   checked={muted}
   disabled={busy}
   onChange={e=>setMuted(e.target.checked)}/>
  Mute Customer
 </label>

 <label>
  <input type="checkbox"
   checked={blocked}
   disabled={busy}
   onChange={e=>setBlocked(e.target.checked)}/>
  Block Customer
 </label>

 <button disabled={busy||!memberId.trim()}
 onClick={()=>void run(async()=>{
  await api('admin/community/members','PATCH',{
   customer_id:memberId.trim(),
   blocked,muted
  });
  setMemberId('');
  setBlocked(false);
  setMuted(false);
  await load('members');
  setNotice('Customer settings saved');
 })}>Save Customer Control</button>

 {rows.map(r=><div key={r.customer_id}
 style={{padding:12}}>
  <p>{r.customer_id}</p>
  <p>{r.blocked?'Blocked':'Allowed'}</p>
  <p>{r.muted?'Muted':'Messaging allowed'}</p>
  <button disabled={busy} onClick={()=>{
   setMemberId(r.customer_id);
   setBlocked(r.blocked===true);
   setMuted(r.muted===true);
  }}>Edit Customer</button>
 </div>)}
 </>}

 <p style={{fontSize:12}}>
 Authorized UAE preview community.
 Do not publish private financial information,
 identity documents, passwords or OTPs.
 </p>

 </div>;
}
