import type {PoolClient} from 'pg';
import {ApiError} from './security.ts';
import {stagingRegistrationAllowed} from './registration204.ts';
import {tutorialHosts,tutorialUpdate,publicTutorials} from './tutorial-config.ts';

async function tutorialGate(c:PoolClient){
 if(process.env.GM265_TUTORIALS_ENABLED!=='true'||
    process.env.RENDER_SERVICE_NAME!=='global-money-uae-staging-204'||
    !stagingRegistrationAllowed())throw new ApiError(503,'Tutorial settings unavailable');
 const ident=(await c.query('SELECT current_database() AS db,current_user AS role')).rows[0];
 if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app')throw new ApiError(503,'Tutorial settings unavailable');
}

export async function readPublicTutorials(c:PoolClient){
 // Public metadata only, so a registration tutorial can be read before sign-in.
 if(process.env.GM265_TUTORIALS_ENABLED!=='true')return {enabled:false,videos:[]};
 await tutorialGate(c);
 const hosts=tutorialHosts(process.env.GM265_TUTORIAL_VIDEO_HOSTS);
 if(!hosts.size)return {enabled:false,videos:[]};
 const rows=(await c.query('SELECT key,video_url,enabled FROM tutorial_videos ORDER BY key')).rows;
 return {enabled:true,videos:publicTutorials(rows,hosts)};
}

export async function manageTutorials(
 c:PoolClient,user:{id:string;role:string},method:string|undefined,
 body:()=>Promise<Record<string,unknown>>,audit:(action:string,target?:string|null)=>Promise<void>){
 if(user.role!=='admin')throw new ApiError(403,'Admin required');
 await tutorialGate(c);
 const hosts=tutorialHosts(process.env.GM265_TUTORIAL_VIDEO_HOSTS);
 if(method==='GET')return {
  allowed_hosts:[...hosts],
  videos:(await c.query('SELECT key,video_url,enabled,updated_at FROM tutorial_videos ORDER BY key')).rows
 };
 if(method!=='PATCH')throw new ApiError(405,'Method not allowed');
 let update:ReturnType<typeof tutorialUpdate>;
 const input=await body();
 try{update=tutorialUpdate(input,hosts);}catch(error){
  throw new ApiError(400,error instanceof Error?error.message:'Invalid tutorial settings');
 }
 const row=(await c.query(
  'UPDATE tutorial_videos SET video_url=$1,enabled=$2,updated_at=now() WHERE key=$3 RETURNING key,video_url,enabled,updated_at',
  [update.video_url,update.enabled,update.key]
 )).rows[0];
 if(!row)throw new ApiError(503,'Tutorial configuration missing');
 await audit('tutorial.preview.settings.update',update.key);
 return row;
}
