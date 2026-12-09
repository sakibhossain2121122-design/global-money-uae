import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendTestPush } from '../src/firebase/sender.ts';

test('Disabled push never calls external network', async () => {
 let calls=0;
 const request: typeof fetch=async()=>{calls++;throw new Error('Unexpected network');};
 await assert.rejects(sendTestPush('x'.repeat(30),{GM264_PUSH_ENABLED:'false'},request),/Push disabled/);
 assert.equal(calls,0);
});
test('Incorrect Firebase project fails before network', async () => {
 let calls=0;
 const request: typeof fetch=async()=>{calls++;throw new Error('Unexpected network');};
 await assert.rejects(sendTestPush('x'.repeat(30),{GM264_PUSH_ENABLED:'true',FIREBASE_PROJECT_ID:'wrong'},request),/Firebase configuration unavailable/);
 assert.equal(calls,0);
});
