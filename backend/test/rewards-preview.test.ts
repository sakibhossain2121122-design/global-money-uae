import test from 'node:test';
import assert from 'node:assert/strict';
import {rewardsPreview} from '../src/rewards-preview.ts';

test('Unrelated API routes remain unaffected',async()=>{
 const result=await rewardsPreview({
  path:'/v1/me',
  method:'GET'
 } as Parameters<typeof rewardsPreview>[0]);
 assert.equal(result,undefined);
});

test('Rewards fail closed when disabled',async()=>{
 const old=process.env.GM265_REWARDS_ENABLED;
 process.env.GM265_REWARDS_ENABLED='false';
 try{
  await assert.rejects(
   rewardsPreview({
    path:'/v1/rewards/spin',
    method:'POST'
   } as Parameters<typeof rewardsPreview>[0]),
   /Rewards preview unavailable/
  );
 }finally{
  if(old===undefined)
   delete process.env.GM265_REWARDS_ENABLED;
  else process.env.GM265_REWARDS_ENABLED=old;
 }
});
