import React,{useRef,useState} from 'react';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;

export default function RewardsControl({api}:{api:Api}){
 const [enabled,setEnabled]=useState(false);
 const [limit,setLimit]=useState('1');
 const [spin,setSpin]=useState('10');
 const [checkin,setCheckin]=useState('5');

 const [code,setCode]=useState('');
 const [points,setPoints]=useState('10');
 const [days,setDays]=useState('30');
 const [uses,setUses]=useState('100');

 const [promos,setPromos]=useState<any[]>([]);
 const [history,setHistory]=useState<any[]>([]);
 const [notice,setNotice]=useState('');
 const [busy,setBusy]=useState(false);
 const [ready,setReady]=useState(false);
 const locked=useRef(false);

 async function run(work:()=>Promise<void>){
  if(locked.current)return;
  locked.current=true;
  setBusy(true);
  setNotice('');
  try{await work();}
  catch(e){
   setNotice(e instanceof Error?e.message:'Request unavailable');
  }finally{
   locked.current=false;
   setBusy(false);
  }
 }

 async function refresh(){
  setReady(false);
  const s=await api('admin/rewards/settings');
  const p=await api('admin/rewards/promos');
  const h=await api('admin/rewards/history');

  if(typeof s?.enabled!=='boolean'||
     !Array.isArray(p)||!Array.isArray(h))
   throw Error('Invalid rewards response');

  setEnabled(s.enabled);
  setLimit(String(s.daily_spin_limit));
  setSpin(String(s.spin_points));
  setCheckin(String(s.checkin_points));
  setPromos(p);
  setHistory(h);
  setReady(true);
 }

 async function save(){
  if(!ready)return;
  if(!window.confirm('Save preview rewards settings? Points have no cash value.'))return;

  await api('admin/rewards/settings','PATCH',{
   enabled,
   daily_spin_limit:Number(limit),
   spin_points:Number(spin),
   checkin_points:Number(checkin)
  });

  setNotice('Settings saved. Refresh to verify.');
  setReady(false);
 }

 async function createPromo(){
  if(!ready)return;
  if(!window.confirm('Create this preview promo code?'))return;

  await api('admin/rewards/promos','POST',{
   code:code.trim().toUpperCase(),
   points:Number(points),
   valid_days:Number(days),
   max_uses:Number(uses),
   enabled:true
  });

  setCode('');
  setReady(false);
  setNotice('Promo created. Refresh to verify.');
 }

 return <section className="editor">
  <h3>Rewards &amp; Bonus Management</h3>
  <p>Premier Preview · Designated test customer only</p>
  <p>Reward points have no cash value or wallet credit.</p>

  <button disabled={busy}
   onClick={()=>void run(refresh)}>
   Refresh Rewards Server
  </button>

  <fieldset disabled={busy||!ready}>
   <legend>Rewards Settings</legend>

   <label>Enable Rewards
    <input type="checkbox" checked={enabled}
     onChange={e=>setEnabled(e.target.checked)}/>
   </label>

   <label>Daily Free Spin Limit
    <input type="number" min="1" max="5"
     value={limit} onChange={e=>setLimit(e.target.value)}/>
   </label>

   <label>Maximum Spin Points
    <input type="number" min="1" max="100"
     value={spin} onChange={e=>setSpin(e.target.value)}/>
   </label>

   <label>Daily Check-in Points
    <input type="number" min="1" max="100"
     value={checkin} onChange={e=>setCheckin(e.target.value)}/>
   </label>

   <button onClick={()=>void run(save)}>
    Save Rewards Settings
   </button>
  </fieldset>

  <fieldset disabled={busy||!ready}>
   <legend>Promo Code Management</legend>

   <label>Promo Code
    <input maxLength={32} value={code}
     onChange={e=>setCode(e.target.value.toUpperCase())}/>
   </label>

   <label>Reward Points
    <input type="number" min="1" max="100"
     value={points} onChange={e=>setPoints(e.target.value)}/>
   </label>

   <label>Validity Days
    <input type="number" min="1" max="90"
     value={days} onChange={e=>setDays(e.target.value)}/>
   </label>

   <label>Maximum Uses
    <input type="number" min="1" max="10000"
     value={uses} onChange={e=>setUses(e.target.value)}/>
   </label>

   <button disabled={!/^[A-Z0-9_-]{3,32}$/.test(code)}
    onClick={()=>void run(createPromo)}>
    Create Preview Promo
   </button>
  </fieldset>

  <h4>Server Promo Codes</h4>
  {promos.map(p=><div className="request-card" key={p.code}>
   <strong>{p.code}</strong>
   <p>{p.points} Points · {p.enabled?'Enabled':'Disabled'}</p>
   <small>Maximum uses: {p.max_uses}</small>
   <p>Expires: {p.expires_at}</p>
  </div>)}

  <h4>Reward Activity History</h4>
  {history.map(h=><div className="request-card" key={h.id}>
   <strong>{h.kind} · +{h.points} Points</strong>
   <p>Customer: {String(h.customer_id).slice(-8)}</p>
   <small>{h.created_at}</small>
  </div>)}

  <p role="status">{notice}</p>
 </section>;
}
