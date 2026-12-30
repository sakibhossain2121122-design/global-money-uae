import test from 'node:test';
import assert from 'node:assert/strict';
import {spinSegments,pickWheelSegment} from '../src/reward-wheel.ts';

test('Maximum 50 produces the approved eight wheel labels',()=>{
 assert.deepEqual(spinSegments(50),[5,10,15,20,5,25,10,50]);
});
test('All allowed admin limits produce eight integer labels within the limit',()=>{
 for(let max=1;max<=100;max++){
   const segments=spinSegments(max);
   assert.equal(segments.length,8);
   assert.equal(Math.max(...segments),max);
   assert.ok(segments.every(p=>Number.isInteger(p)&&p>=1&&p<=max));
 }
});
test('Every selected sector matches the actual awarded points including duplicates',()=>{
 const segments=spinSegments(50);
 for(let i=0;i<8;i++)assert.deepEqual(pickWheelSegment(segments,limit=>{
   assert.equal(limit,8);
   return i;
 }),{index:i,points:segments[i]});
});
test('Invalid limits and selections fail closed',()=>{
 for(const max of [0,101,1.5,NaN])assert.throws(()=>spinSegments(max),RangeError);
 assert.throws(()=>pickWheelSegment([1,2]),RangeError);
 assert.throws(()=>pickWheelSegment(spinSegments(50),()=>8),RangeError);
});
