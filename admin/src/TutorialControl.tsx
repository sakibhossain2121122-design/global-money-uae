import React,{useRef,useState} from 'react';

type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
const titles={add_money:'Add Money',send_money:'Send Money',account_opening:'Account Opening'} as const;
type Key=keyof typeof titles;
type Video={key:Key;video_url:string|null;enabled:boolean;updated_at?:string};
const keys=Object.keys(titles) as Key[];

function validUrl(value:string|null,hosts:string[]){
 if(value===null||value==='')return true;
 try{
  const u=new URL(value);
  return value.length<=512&&value===value.trim()&&u.protocol==='https:'&&
    hosts.includes(u.hostname)&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&
    u.pathname.toLowerCase().endsWith('.mp4');
 }catch{return false;}
}

export default function TutorialControl({api}:{api:Api}){
 const [videos,setVideos]=useState<Video[]>([]);
 const [hosts,setHosts]=useState<string[]>([]);
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const lock=useRef(false);

 async function refresh(){
  setReady(false);
  const data=await api('admin/tutorials');
  if(!Array.isArray(data?.allowed_hosts)||!data.allowed_hosts.every((h:unknown)=>typeof h==='string')||
     !Array.isArray(data?.videos)||data.videos.length!==3||
     !keys.every(k=>data.videos.filter((v:any)=>v?.key===k&&typeof v.enabled==='boolean'&&
        (v.video_url===null||typeof v.video_url==='string')).length===1))
   throw new Error('Invalid tutorial configuration response.');
  setHosts(data.allowed_hosts);
  setVideos(keys.map(k=>data.videos.find((v:Video)=>v.key===k)));
  setReady(true);
 }

 async function run(action:()=>Promise<void>){
  if(lock.current)return;
  lock.current=true;setBusy(true);setNotice('');
  try{await action();}
  catch(e){setReady(false);setNotice(e instanceof Error?e.message:'Tutorial server unavailable.');}
  finally{lock.current=false;setBusy(false);}
 }

 function change(key:Key,patch:Partial<Video>){
  setVideos(previous=>previous.map(v=>v.key===key?{...v,...patch}:v));
 }

 async function save(video:Video){
  if(!ready||!validUrl(video.video_url,hosts)||(video.enabled&&!video.video_url))return;
  if(video.enabled&&!window.confirm('Publish this public sample tutorial? Confirm it contains no customer information, passwords, OTPs, or real payment instructions.'))return;
  setReady(false);
  await api('admin/tutorials','PATCH',{
   key:video.key,video_url:video.video_url||null,enabled:video.enabled
  });
  // Re-read server state, then mark success. Other unsaved rows are discarded.
  await refresh();
  setNotice(titles[video.key]+' settings saved and verified.');
 }

 return <section className="editor">
  <h3>Video Tutorial Management</h3>
  <p>Upload the sample MP4 to an approved media host, then paste its public HTTPS URL below. Videos are not stored on this admin server. Saving a tutorial does not enable payments or social login.</p>
  <button disabled={busy} onClick={()=>void run(refresh)}>Refresh Video Settings</button>
  <p>Allowed media hosts: {hosts.length?hosts.join(', '):'Not configured'}</p>
  <div style={{display:'grid',gap:12}}>
   {videos.map(video=><fieldset key={video.key} disabled={busy||!ready}>
    <legend>{titles[video.key]}</legend>
    <p>{video.key==='account_opening'?'Shown on the account-opening screen before sign-in.':'Shown at the top of the corresponding customer screen.'}</p>
    <label>Approved MP4 link
     <input type="url" maxLength={512} placeholder="https://media.example.com/tutorial.mp4"
      value={video.video_url??''} onChange={e=>change(video.key,{video_url:e.target.value})}/>
    </label>
    <label><input type="checkbox" checked={video.enabled} onChange={e=>change(video.key,{enabled:e.target.checked})}/> Show tutorial in app</label>
    <button disabled={!validUrl(video.video_url,hosts)||(video.enabled&&!video.video_url)}
      onClick={()=>void run(()=>save(video))}>Save {titles[video.key]} Video</button>
    {!validUrl(video.video_url,hosts)&&<p>Use an HTTPS MP4 URL from an approved host, without query parameters.</p>}
    <small>Last saved: {video.updated_at??'Not available'}</small>
   </fieldset>)}
  </div>
  <p role="status">{notice}</p>
 </section>;
}
