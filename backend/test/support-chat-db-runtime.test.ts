import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {createConversation,listMessages,sendMessage} from '../src/support-chat/live-chat.ts';

test('Private Chat Runtime',async()=>{
 const pool=new pg.Pool({
 host:'127.0.0.1',
 port:55432,
 user:'gmtest',
 database:'gm263_chat_1796573015_test',
 password:process.env.PGPASSWORD
 });

 try{
 const c=await pool.connect();
 try{
 assert.equal((await c.query(
 'SELECT current_database() AS db'
 )).rows[0].db,'gm263_chat_1796573015_test');

 await c.query('BEGIN');

 const customer={id:randomUUID(),role:'customer'};
 const admin={id:randomUUID(),role:'admin'};
 const stranger={id:randomUUID(),role:'customer'};

 for(const u of [customer,admin,stranger]){
 await c.query(
 'INSERT INTO customers(id,email,password_hash,name,role) VALUES($1,$2,$3,$4,$5)',
 [u.id,u.id+'@test.invalid','unusable','Test fixture',u.role]
 );
 }

 await c.query('SET LOCAL ROLE gm_app');
 await c.query('UPDATE support_chat_settings SET live_chat_enabled=true,chatbot_enabled=false WHERE id=true');

 const chat=await createConversation(c,customer);
 assert.ok(chat.id);

 await sendMessage(c,customer,{
 conversation_id:chat.id,message:'বাংলা টেস্ট'
 });

 assert.ok((await listMessages(c,admin,chat.id))
 .some((r:any)=>r.message==='বাংলা টেস্ট'));

 await sendMessage(c,admin,{
 conversation_id:chat.id,message:'English reply'
 });

 assert.ok((await listMessages(c,customer,chat.id))
 .some((r:any)=>r.message==='English reply'));

 await assert.rejects(listMessages(c,stranger,chat.id));

 await assert.rejects(sendMessage(c,stranger,{
 conversation_id:chat.id,message:'Unauthorized'
 }));

 console.log('PASS: Private bilingual chat and privacy');
 }finally{
 await c.query('ROLLBACK');
 c.release();
 }
 }finally{
 await pool.end();
 }
});
