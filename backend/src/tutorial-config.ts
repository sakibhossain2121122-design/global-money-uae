export const TUTORIAL_KEYS=['add_money','send_money','account_opening'] as const;
type TutorialKey=typeof TUTORIAL_KEYS[number];

export function tutorialHosts(raw:string|undefined):Set<string>{
 const hosts=new Set<string>();
 for(const value of (raw??'').split(',')){
  const host=value.trim().toLowerCase();
  if(/^[a-z0-9]+(?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(host))hosts.add(host);
 }
 return hosts;
}

export function tutorialUrl(input:unknown,hosts:ReadonlySet<string>):string{
 if(typeof input!=='string'||input.length>512||input!==input.trim())
   throw new TypeError('Invalid tutorial video URL');
 let url:URL;
 try{url=new URL(input);}catch{throw new TypeError('Invalid tutorial video URL');}
 if(url.protocol!=='https:'||url.username||url.password||url.port||url.search||url.hash||
    !hosts.has(url.hostname)||!url.pathname.toLowerCase().endsWith('.mp4')||
    url.href.length>512)
   throw new TypeError('Only an approved public HTTPS MP4 URL is allowed');
 return url.href;
}

export function tutorialUpdate(body:Record<string,unknown>,hosts:ReadonlySet<string>){
 if(!TUTORIAL_KEYS.includes(body.key as TutorialKey)||typeof body.enabled!=='boolean'||
    Object.keys(body).some(key=>!['key','enabled','video_url'].includes(key)))
   throw new TypeError('Invalid tutorial settings');
 const url=body.video_url===null||body.video_url===''?null:tutorialUrl(body.video_url,hosts);
 if(body.enabled&&!url)throw new TypeError('Enabled tutorial requires a video URL');
 return {key:body.key as TutorialKey,enabled:body.enabled,video_url:url};
}

export function publicTutorials(rows:ReadonlyArray<{key:string;video_url:unknown;enabled:boolean}>,hosts:ReadonlySet<string>){
 return rows.flatMap(row=>{
  if(!row.enabled||!TUTORIAL_KEYS.includes(row.key as TutorialKey))return [];
  try{return [{key:row.key,video_url:tutorialUrl(row.video_url,hosts)}];}catch{return [];}
 });
}
