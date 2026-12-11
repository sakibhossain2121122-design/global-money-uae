import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {PoolClient} from 'pg';

import {
 listMessages,
 sendMessage
} from '../../src/support-chat/live-chat.ts';

const owner={
 id:'11111111-1111-4111-8111-111111111111',
 role:'customer'
};

const stranger={
 id:'22222222-2222-4222-8222-222222222222',
 role:'customer'
};

const admin={
 id:'33333333-3333-4333-8333-333333333333',
 role:'admin'
};

const chatId='44444444-4444-4444-8444-444444444444';

function mockDatabase(){
 const calls:string[]=[];

 const db={
  query:async(sql:string)=>{
   calls.push(sql);

   if(sql.includes('FOR UPDATE')){
    return {rows:[{
     id:chatId,
     customer_id:owner.id,
     status:'open'
    }]};
   }

   if(sql.includes('support_chat_messages')){
    return {rows:[{
     sender_type:'customer',
     message:'Sample private message'
    }]};
   }

   return {rows:[]};
  }
 } as unknown as PoolClient;

 return {db,calls};
}

test('Customer can read own conversation',async()=>{
 const {db}=mockDatabase();
 const rows=await listMessages(db,owner,chatId);
 assert.equal(rows.length,1);
});

test('Other customer cannot read private chat',async()=>{
 const {db,calls}=mockDatabase();

 await assert.rejects(
  listMessages(db,stranger,chatId),
  /Conversation not found/
 );

 assert.equal(
  calls.some(s=>s.includes('support_chat_messages')),
  false
 );
});

test('Other customer cannot send private message',async()=>{
 const {db,calls}=mockDatabase();

 await assert.rejects(
  sendMessage(db,stranger,{
   conversation_id:chatId,
   message:'Unauthorized sample'
  }),
  /Conversation not found/
 );

 assert.equal(
  calls.some(s=>s.includes('INSERT INTO')),
  false
 );
});

test('Admin can read support conversation',async()=>{
 const {db}=mockDatabase();
 const rows=await listMessages(db,admin,chatId);
 assert.equal(rows.length,1);
});

test('Unknown role cannot read conversation',async()=>{
 const {db}=mockDatabase();

 await assert.rejects(
  listMessages(db,{
   id:stranger.id,
   role:'unknown'
  },chatId),
  /Conversation not found/
 );
});
