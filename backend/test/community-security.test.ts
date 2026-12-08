import test from 'node:test';
import assert from 'node:assert/strict';
import type {PoolClient} from 'pg';
import {community} from '../src/community/community.ts';

const customer={
 id:'11111111-1111-4111-8111-111111111111',
 role:'customer'
};

function mock(options:Record<string,boolean>={}){
 return {
  async query(sql:string){
   if(sql.includes('FROM uae_community_settings'))
    return {rows:[{
     enabled:options.enabled!==false,
     customer_posting:true,
     moderation_required:true
    }]};

   if(sql.includes('FROM customers'))
    return {rows:options.uae===false?[]:[customer]};

   if(sql.includes('FROM uae_community_members'))
    return {rows:[{
     blocked:options.blocked===true,
     muted:options.muted===true
    }]};

   if(sql.includes('UPDATE uae_community_members')
      && sql.includes('SET last_seen_at=now()'))
    return {rows:[],rowCount:1};

   if(sql.includes('INSERT INTO community_daily_activity'))
    return {rows:[],rowCount:1};

   throw new Error('Unexpected query');
  }
 } as unknown as PoolClient;
}

test('Customer cannot access admin controls',async()=>{
 await assert.rejects(
  community(mock(),customer,
   '/v1/admin/community/config','PATCH',{}),
  /Admin required/
 );
});

test('Non UAE account rejected',async()=>{
 await assert.rejects(
  community(mock({uae:false}),customer,
   '/v1/community/config','GET',{}),
  /UAE customer required/
 );
});

test('Blocked customer rejected',async()=>{
 await assert.rejects(
  community(mock({blocked:true}),customer,
   '/v1/community/messages','GET',{}),
  /Community access restricted/
 );
});

test('Disabled community rejects customer',async()=>{
 await assert.rejects(
  community(mock({enabled:false}),customer,
   '/v1/community/config','GET',{}),
  /Community disabled/
 );
});

test('Muted customer cannot post',async()=>{
 await assert.rejects(
  community(mock({muted:true}),customer,
   '/v1/community/messages','POST',{
    message:'Hello',language:'en'
   }),
  /Posting unavailable/
 );
});

test('Eligible UAE customer can read config',async()=>{
 const result=await community(
  mock(),customer,
  '/v1/community/config','GET',{}
 );
 assert.equal(result.enabled,true);
});
