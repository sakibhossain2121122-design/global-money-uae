import type {PoolClient} from 'pg';
import {ApiError,text,uuid} from '../security.ts';

type User={id:string;role:string};

function requireAdmin(user:User){
 if(user.role!=='admin')
  throw new ApiError(403,'Admin required');
}

export async function listReplies(
 c:PoolClient,user:User
){
 requireAdmin(user);

 return (await c.query(`
 SELECT id,keyword,reply,language,
 enabled,created_at
 FROM support_chat_replies
 ORDER BY created_at DESC LIMIT 500`
 )).rows;
}

export async function saveReply(
 c:PoolClient,user:User,
 body:Record<string,unknown>
){
 requireAdmin(user);

 if(Object.keys(body).some(k=>
  !['id','keyword','reply',
  'language','enabled'].includes(k)))
  throw new ApiError(400,'Invalid fields');

 const keyword=text(body.keyword,1,200);
 const reply=text(body.reply,1,2000);
 const language=body.language;
 const enabled=body.enabled;

 if(language!=='en' && language!=='bn')
  throw new ApiError(400,'Invalid language');

 if(typeof enabled!=='boolean')
  throw new ApiError(400,'Boolean required');

 if(body.id!==undefined){
  const id=uuid(body.id);

  const r=await c.query(`
   UPDATE support_chat_replies
   SET keyword=$1,reply=$2,
   language=$3,enabled=$4
   WHERE id=$5 RETURNING id`,
   [keyword,reply,language,enabled,id]);

  if(!r.rowCount)
   throw new ApiError(404,'Reply not found');

  return r.rows[0];
 }

 return (await c.query(`
 INSERT INTO support_chat_replies
 (keyword,reply,language,enabled)
 VALUES($1,$2,$3,$4)
 RETURNING id`,
 [keyword,reply,language,enabled]
 )).rows[0];
}

export async function disableReply(
 c:PoolClient,user:User,id:unknown
){
 requireAdmin(user);

 const r=await c.query(`
 UPDATE support_chat_replies
 SET enabled=false
 WHERE id=$1 RETURNING id`,
 [uuid(id)]);

 if(!r.rowCount)
  throw new ApiError(404,'Reply not found');

 return {ok:true,enabled:false};
}
