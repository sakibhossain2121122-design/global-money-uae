import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 chatbotReply,
 type BotReply
} from '../../src/support-chat/chatbot.ts';

const rules: BotReply[] = [
 {
  keyword:'hello',
  reply:'Welcome to GLOBAL MONEY UAE',
  language:'en',
  enabled:true
 },
 {
  keyword:'সাহায্য',
  reply:'কীভাবে সাহায্য করতে পারি?',
  language:'bn',
  enabled:true
 },
 {
  keyword:'disabled',
  reply:'Unavailable',
  language:'en',
  enabled:false
 }
];

test('English automatic reply',()=>{
 assert.equal(
  chatbotReply('HELLO',rules,true),
  rules[0].reply
 );
});

test('Bengali automatic reply',()=>{
 assert.equal(
  chatbotReply('সাহায্য',rules,true),
  rules[1].reply
 );
});

test('Admin chatbot OFF',()=>{
 assert.equal(
  chatbotReply('hello',rules,false),
  null
 );
});

test('Disabled reply is ignored',()=>{
 assert.equal(
  chatbotReply('disabled',rules,true),
  null
 );
});

test('Unknown message has no invented reply',()=>{
 assert.equal(
  chatbotReply('unknown',rules,true),
  null
 );
});

test('Empty message is ignored',()=>{
 assert.equal(chatbotReply('',rules,true),null);
});
