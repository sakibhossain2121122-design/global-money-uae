import {randomInt} from 'node:crypto';

// Eight equally sized visual sectors clockwise from 12 o'clock.
// At an admin maximum of 50, the requested labels are displayed unchanged.
const STANDARD_SEGMENTS = [5,10,15,20,5,25,10,50] as const;

export function spinSegments(maxPoints:number):number[]{
 if(!Number.isInteger(maxPoints)||maxPoints<1||maxPoints>100)
   throw new RangeError('Invalid maximum spin points');
 return STANDARD_SEGMENTS.map(points=>Math.max(1,Math.floor(points*maxPoints/50)));
}

export function pickWheelSegment(segments:readonly number[], draw:(max:number)=>number=randomInt){
 if(segments.length!==8||segments.some(p=>!Number.isInteger(p)||p<1||p>100))
   throw new RangeError('Invalid spin wheel segments');
 const index=draw(segments.length);
 if(!Number.isInteger(index)||index<0||index>=segments.length)
   throw new RangeError('Invalid spin wheel index');
 return {index,points:segments[index]};
}

export function dailySpinStatus(limit:number,used:number){
 if(!Number.isInteger(limit)||limit<1||limit>5||!Number.isInteger(used)||used<0)
   throw new RangeError('Invalid daily spin usage');
 return {
   spin_used_today:used,
   spin_remaining_today:Math.max(0,limit-used),
   spin_limit_reached:used>=limit
 };
}
