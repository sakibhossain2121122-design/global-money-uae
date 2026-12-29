import type pg from 'pg';
import {GoogleAuth} from 'google-auth-library';
import {ApiError, text, uuid} from './security.ts';

const officers = ['Administrator','Relationship Manager','Accounts Officer'];
const auth = new GoogleAuth({scopes:['https://www.googleapis.com/auth/firebase.messaging']});

// Generic data only. A committed inbox entry survives provider outages.
export async function notify(pool:pg.Pool, customer:string) {
 const project = process.env.FCM_PROJECT_ID;
 if (!project || !/^[a-z0-9-]+$/.test(project)) return;
 const devices = await pool.query(`SELECT device_token FROM premier_devices d
   JOIN sessions s ON s.token_hash=d.session_hash JOIN customers c ON c.id=s.customer_id
   WHERE customer_id=$1 AND expires_at>now() AND c.status='active'`,[customer]);
 for (const {device_token} of devices.rows) {
  try {
   await auth.request({
    url:'https://fcm.googleapis.com/v1/projects/'+project+'/messages:send',
    method:'POST', timeout:8000,
    data:{message:{token:device_token,data:{event:'support'},android:{priority:'high',ttl:'300s'}}}
   });
  } catch { console.warn('Support push unavailable'); }
 }
}

export async function premier(c:pg.PoolClient, actor:string, session:string, admin:boolean,
 method:string, b:Record<string,unknown>, audit:(action:string,target:string)=>Promise<void>,
 push:(customer:string)=>void) {
 if (admin && method==='GET') {
  return (await c.query(`SELECT c.id,c.email,c.name,e.created_at AS last_activity
   FROM customers c LEFT JOIN LATERAL (SELECT created_at FROM premier_events
    WHERE customer_id=c.id ORDER BY id DESC LIMIT 1) e ON true
   WHERE c.role='customer' ORDER BY last_activity DESC NULLS LAST,c.email`)).rows;
 }
 if (method!=='POST' && method!=='GET') throw new ApiError(405,'Unsupported method');
 const id = admin ? uuid(b.customer) : actor;
 if (admin && !(await c.query("SELECT id FROM customers WHERE id=$1 AND role='customer' FOR UPDATE",[id])).rowCount)
  throw new ApiError(404,'Customer unavailable');
 if (!admin && b.action==='device') {
  const token=text(b.token,32,4096);
  if (!/^[a-zA-Z0-9_:-]+$/.test(token)) throw new ApiError(400,'Invalid device');
  await c.query('DELETE FROM premier_devices WHERE session_hash=$1',[session]);
  await c.query(`INSERT INTO premier_devices VALUES($1,$2)
   ON CONFLICT(device_token) DO UPDATE SET session_hash=excluded.session_hash`,[session,token]);
  return {ok:true};
 }
 if (!admin && b.action==='read') {
  const event=text(b.id,1,18);
  if (!/^\d+$/.test(event)) throw new ApiError(400,'Invalid notification');
  await c.query('UPDATE premier_events SET read_at=now() WHERE customer_id=$1 AND sender_id<>$1 AND id=$2 AND read_at IS NULL',[id,event]);
 } else if (b.action==='chat' || (admin && b.action==='invite')) {
  let officer='Administrator', message:string;
  if (b.action==='invite') {
   const link=b.link===null ? null : text(b.link,1,100);
   if (link && !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{22}$/.test(link))
    throw new ApiError(400,'Invalid WhatsApp invitation');
   await c.query('DELETE FROM premier_groups WHERE customer_id=$1',[id]);
   if (link && !(await c.query('INSERT INTO premier_groups VALUES($1,$2) ON CONFLICT DO NOTHING',[id,link])).rowCount)
    throw new ApiError(409,'Invitation already assigned');
   message=link?'Your private WhatsApp invitation is ready.':'Your WhatsApp invitation was removed.';
  } else {
   officer=text(b.officer);
   if (!officers.includes(officer)) throw new ApiError(400,'Invalid officer');
   message=text(b.message,1,2000);
  }
  await c.query('INSERT INTO premier_events(customer_id,sender_id,officer,message) VALUES($1,$2,$3,$4)',[id,actor,officer,message]);
  await audit('premier.'+b.action,id);
  if (admin) push(id);
 } else if (method==='POST' && !(admin && b.action==='view')) throw new ApiError(400,'Invalid action');
 const group=await c.query('SELECT invitation FROM premier_groups WHERE customer_id=$1',[id]);
 const events=await c.query(`SELECT id,officer,message,created_at,sender_id=customer_id AS outgoing,read_at
   FROM premier_events WHERE customer_id=$1 ORDER BY id DESC LIMIT 100`,[id]);
 return {officers,link:group.rows[0]?.invitation??null,events:events.rows};
}
