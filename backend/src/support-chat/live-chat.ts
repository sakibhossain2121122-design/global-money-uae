import type {PoolClient} from 'pg';
import {ApiError,uuid,text} from '../security.ts';
import {getSupportSettings} from './settings.ts';
import {chatbotReply} from './chatbot.ts';

type ChatUser = {
 id:string;
 role:string;
};

export async function createConversation(
 c:PoolClient,user:ChatUser
){
 if(user.role!=='customer')
  throw new ApiError(403,'Customer required');

 const cfg=await getSupportSettings(c);

 if(!cfg.live_chat_enabled && !cfg.chatbot_enabled)
  throw new ApiError(503,'Chat unavailable');

 return (await c.query(`
 INSERT INTO support_chat_conversations(customer_id)
 VALUES($1)
 RETURNING id,status,created_at`,
 [user.id])).rows[0];
}

export async function listConversations(
 c:PoolClient,user:ChatUser
){
 if(user.role==='admin'){
  return (await c.query(`
   SELECT s.id,s.customer_id,s.agent_id,
   s.status,s.updated_at,c.name,c.uae_mobile
   FROM support_chat_conversations s
   JOIN customers c ON c.id=s.customer_id
   ORDER BY s.updated_at DESC LIMIT 100`
  )).rows;
 }

 if(user.role!=='customer')
  throw new ApiError(403,'Access denied');

 return (await c.query(`
 SELECT id,status,created_at,updated_at
 FROM support_chat_conversations
 WHERE customer_id=$1
 ORDER BY updated_at DESC LIMIT 100`,
 [user.id])).rows;
}

async function requireConversation(
 c:PoolClient,user:ChatUser,id:string
){
 const r=await c.query(`
 SELECT * FROM support_chat_conversations
 WHERE id=$1 FOR UPDATE`,[id]);

 const chat=r.rows[0];

 if(!chat ||
  (user.role!=='admin' &&
   (user.role!=='customer' ||
    chat.customer_id!==user.id)))
  throw new ApiError(404,'Conversation not found');

 return chat;
}

export async function listMessages(
 c:PoolClient,user:ChatUser,conversationId:unknown
){
 const id=uuid(conversationId);
 await requireConversation(c,user,id);

 return (await c.query(`
 SELECT * FROM (
  SELECT id,sender_type,message,created_at
  FROM support_chat_messages
  WHERE conversation_id=$1
  ORDER BY created_at DESC,id DESC LIMIT 100
 ) recent
 ORDER BY created_at,id`,[id])).rows;
}

export async function sendMessage(
 c:PoolClient,user:ChatUser,
 body:Record<string,unknown>
){
 if(Object.keys(body).some(
  k=>!['conversation_id','message'].includes(k)))
  throw new ApiError(400,'Invalid message fields');

 const id=uuid(body.conversation_id);
 const message=text(body.message,1,2000);

 await c.query(
  'SELECT pg_advisory_xact_lock(hashtext($1))',
  ['support-chat:'+user.id]
 );

 const chat=await requireConversation(c,user,id);

 if(chat.status==='closed')
  throw new ApiError(409,'Conversation closed');

 const cfg=await getSupportSettings(c);

 if(user.role==='admin' && !cfg.live_chat_enabled)
  throw new ApiError(503,'Live chat disabled');

 if(user.role==='customer' &&
  !cfg.live_chat_enabled && !cfg.chatbot_enabled)
  throw new ApiError(503,'Chat disabled');

 const recent=await c.query(`
 SELECT count(*)::int AS total
 FROM support_chat_messages
 WHERE sender_id=$1
 AND created_at>now()-interval '1 minute'`,
 [user.id]);

 if(recent.rows[0].total>=10)
  throw new ApiError(429,'Chat rate limit');

 const sender=user.role==='admin'
  ?'agent':'customer';

 const saved=await c.query(`
 INSERT INTO support_chat_messages
 (conversation_id,sender_id,sender_type,message)
 VALUES($1,$2,$3,$4)
 RETURNING id,created_at`,
 [id,user.id,sender,message]);

 if(user.role==='customer' &&
    cfg.chatbot_enabled){

  const rules=(await c.query(`
   SELECT keyword,reply,language,enabled
   FROM support_chat_replies
   WHERE enabled=true
   ORDER BY created_at,id LIMIT 500`
  )).rows;

  const reply=chatbotReply(message,rules,true);

  if(reply){
   await c.query(`
    INSERT INTO support_chat_messages
    (conversation_id,sender_type,message)
    VALUES($1,'bot',$2)`,[id,reply]);
  }
 }

 await c.query(`
 UPDATE support_chat_conversations
 SET updated_at=now()
 WHERE id=$1`,[id]);

 return saved.rows[0];
}
