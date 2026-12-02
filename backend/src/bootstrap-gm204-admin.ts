import pg from 'pg';
import {pathToFileURL} from 'node:url';
import {hashPassword,email,text,password} from './security.ts';

// Never fall back to DATABASE_URL or shared bootstrap secrets.
export function stagingOwnerUrl(raw:string|undefined):URL {
 if(!raw)throw new Error('GM204_OWNER_DATABASE_URL required');
 const u=new URL(raw);
 if(!['postgres:','postgresql:'].includes(u.protocol) ||
    u.hostname!=='dpg-dc7ih7gn74is73bb79gg-a.ohio-postgres.render.com' ||
    u.pathname!=='/gm204_staging' || u.username!=='gm204_owner' ||
    (u.port!==''&&u.port!=='5432') || !u.password ||
    u.hash!=='' || [...u.searchParams.keys()].some(k=>k!=='sslmode') ||
    u.searchParams.getAll('sslmode').length>1 ||
    (u.searchParams.has('sslmode')&&!['require','verify-full'].includes(u.searchParams.get('sslmode')!)))
   throw new Error('Not the approved GM204 staging owner connection');
 return u;
}
export async function bootstrapGm204(env:NodeJS.ProcessEnv=process.env){
 const u=stagingOwnerUrl(env.GM204_OWNER_DATABASE_URL);
 if(env.GM204_CONFIRM_FIRST_ADMIN!=='gm204_staging')throw new Error('Explicit staging confirmation required');
 const mail=email(env.GM204_ADMIN_EMAIL);
 const name=text(env.GM204_ADMIN_NAME??'Staging Administrator',1,100);
 const pass=password(env.GM204_ADMIN_PASSWORD);
 if(pass.length<24)throw new Error('Admin password must be at least 24 characters');
 const pool=new pg.Pool({host:u.hostname,port:5432,database:'gm204_staging',user:'gm204_owner',password:decodeURIComponent(u.password),ssl:{rejectUnauthorized:true},connectionTimeoutMillis:10000});
 try{
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   const identity=(await c.query('SELECT current_database() AS db,current_user AS role')).rows[0];
   if(identity?.db!=='gm204_staging'||identity?.role!=='gm204_owner')throw new Error('Staging identity mismatch');
   await c.query('SELECT pg_advisory_xact_lock($1)',[48281001]);
   if((await c.query("SELECT id FROM customers WHERE role='admin' LIMIT 1")).rowCount!==0)throw new Error('Administrator already exists');
   if((await c.query('SELECT id FROM customers WHERE email=$1',[mail])).rowCount!==0)throw new Error('Email already registered');
   const hash=await hashPassword(pass);
   const row=(await c.query("INSERT INTO customers(email,password_hash,name,role,status) VALUES($1,$2,$3,'admin','active') RETURNING id",[mail,hash,name])).rows[0];
   await c.query("INSERT INTO audit_logs(actor_id,action,target) VALUES($1,'admin.bootstrap.staging',$2)",[row.id,row.id]);
   await c.query('COMMIT');
   console.log('GM204 staging first administrator created');
  }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
 }finally{await pool.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 bootstrapGm204().catch(()=>{console.error('GM204 bootstrap rejected or failed; no credentials logged. Verify staging configuration and existing account count.');process.exitCode=1;});
}
