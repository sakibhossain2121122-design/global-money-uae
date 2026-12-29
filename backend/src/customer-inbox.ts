import type {PoolClient} from 'pg';
import {ApiError,uuid} from './security.ts';

type Customer={id:string;role:string};
function requireCustomer(user:Customer){
 if(user.role!=='customer')throw new ApiError(403,'Customer required');
}
export async function readInbox(c:PoolClient,user:Customer){
 requireCustomer(user);
 return (await c.query(
  "SELECT id,'GLOBAL MONEY UAE Preview' AS title,message,created_at,read_at FROM customer_announcements WHERE customer_id=$1 ORDER BY created_at DESC,id DESC LIMIT 100",
  [user.id]
 )).rows;
}
export async function markInboxRead(c:PoolClient,user:Customer,id:unknown){
 requireCustomer(user);
 const updated=await c.query(
  'UPDATE customer_announcements SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND customer_id=$2 RETURNING id,read_at',
  [uuid(id),user.id]
 );
 if(!updated.rowCount)throw new ApiError(404,'Notification not found');
 return updated.rows[0];
}
