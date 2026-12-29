import type {PoolClient} from 'pg';
import {ApiError,uuid} from './security.ts';

export async function readSupportTeam(c:PoolClient,user:{id:string,role:string},target:unknown){
 if(user.role==='customer'){
  if(target!==null && target!==undefined && target!==user.id)throw new ApiError(403,'Customer access required');
  const id=uuid(user.id);
  const officers=(await c.query(
   `SELECT officer_role,officer_name,photo_url FROM customer_support_team
    WHERE customer_id=$1 AND active=true ORDER BY officer_role`,[id]
  )).rows;
  const group=officers.length===3?(await c.query(
   `SELECT invite_url,welcome_message FROM customer_private_support_group
    WHERE customer_id=$1 AND active=true`,[id]
  )).rows[0]:null;
  return {officers,group_url:group?.invite_url??null,welcome_message:group?.welcome_message??''};
 }
 if(user.role!=='admin')throw new ApiError(403,'Admin required');
 const id=uuid(target);
 if(!(await c.query("SELECT id FROM customers WHERE id=$1 AND role='customer'",[id])).rowCount)
  throw new ApiError(404,'Customer not found');
 const officers=(await c.query(
  `SELECT officer_role,officer_name,whatsapp_number,photo_url,active,updated_at
   FROM customer_support_team WHERE customer_id=$1 ORDER BY officer_role`,[id]
 )).rows;
 const group=(await c.query(
  `SELECT invite_url,welcome_message,active,updated_at
   FROM customer_private_support_group WHERE customer_id=$1`,[id]
 )).rows[0]??null;
 return {customer_id:id,officers,group};
}
