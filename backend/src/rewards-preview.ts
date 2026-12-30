import type {PoolClient} from 'pg';
import {randomInt} from 'node:crypto';
import {spinSegments, pickWheelSegment, dailySpinStatus} from './reward-wheel.ts';
import {ApiError} from './security.ts';
import {gm240Customer} from './gm240-add-money.ts';
import {stagingRegistrationAllowed} from './registration204.ts';

type Args={
 c:PoolClient;
 path:string;
 method:string|undefined;
 user:{id:string;role:string};
 body:()=>Promise<Record<string,unknown>>;
 audit:(action:string,target?:string|null)=>Promise<void>;
};

function integer(v:unknown,min:number,max:number){
 if(typeof v!=='number'||!Number.isInteger(v)||v<min||v>max)
   throw new ApiError(400,'Invalid numeric setting');
 return v;
}

export async function rewardsPreview(a:Args){
 const {c,path,method,user,body,audit}=a;
 const admin=path.startsWith('/v1/admin/rewards');
 const customer=path.startsWith('/v1/rewards');
 if(!admin&&!customer)return undefined;

 if(process.env.GM265_REWARDS_ENABLED!=='true'||
    process.env.RENDER_SERVICE_NAME!=='global-money-uae-staging-204'||
    !stagingRegistrationAllowed())
   throw new ApiError(503,'Rewards preview unavailable');

 const ident=(await c.query(
   'SELECT current_database() AS db,current_user AS role'
 )).rows[0];

 if(ident?.db!=='gm204_staging'||ident?.role!=='gm_app')
   throw new ApiError(503,'Rewards preview unavailable');

 if(admin&&user.role!=='admin')
   throw new ApiError(403,'Admin required');

 if(customer){
   if(user.role!=='customer'||
      user.id!==process.env.GM265_REWARDS_TEST_CUSTOMER_ID)
     throw new ApiError(403,'Designated test customer required');
   await gm240Customer(c,user.id);
 }

 const control=(await c.query(
   'SELECT maintenance FROM development_control WHERE id=true'
 )).rows[0];

 if(control?.maintenance!==false)
   throw new ApiError(503,'Maintenance');

 // Serialize preview claims and configuration updates.
 const settings=(await c.query(
   'SELECT * FROM reward_settings WHERE id=true FOR UPDATE'
 )).rows[0];

 if(!settings)
   throw new ApiError(503,'Rewards settings unavailable');

 if(admin&&path==='/v1/admin/rewards/settings'){
   if(method==='GET')return settings;
   if(method!=='PATCH')
     throw new ApiError(405,'Method not allowed');

   const b=await body();
   if(typeof b.enabled!=='boolean')
     throw new ApiError(400,'Invalid enabled setting');

   const updated=(await c.query(
     `UPDATE reward_settings SET enabled=$1,
      daily_spin_limit=$2,spin_points=$3,
      checkin_points=$4 WHERE id=true RETURNING *`,
     [b.enabled,integer(b.daily_spin_limit,1,5),
      integer(b.spin_points,1,100),
      integer(b.checkin_points,1,100)]
   )).rows[0];

   await audit('rewards.preview.settings');
   return updated;
 }

 if(admin&&path==='/v1/admin/rewards/promos'){
   if(method==='GET')
     return (await c.query(
       'SELECT * FROM reward_promos ORDER BY code LIMIT 100'
     )).rows;

   if(method!=='POST')
     throw new ApiError(405,'Method not allowed');

   const b=await body();
   const code=String(b.code??'').trim().toUpperCase();

   if(!/^[A-Z0-9_-]{3,32}$/.test(code)||
      typeof b.enabled!=='boolean')
     throw new ApiError(400,'Invalid promo');

   const days=integer(b.valid_days,1,90);

   const row=(await c.query(
     `INSERT INTO reward_promos
      (code,points,enabled,expires_at,max_uses)
      VALUES($1,$2,$3,now()+$4::int*interval '1 day',$5)
      ON CONFLICT(code) DO NOTHING RETURNING *`,
     [code,integer(b.points,1,100),b.enabled,
      days,integer(b.max_uses,1,10000)]
   )).rows[0];

   if(!row)throw new ApiError(409,'Promo already exists');
   await audit('rewards.preview.promo.create',code);
   return row;
 }

 if(admin&&path==='/v1/admin/rewards/history'&&method==='GET')
   return (await c.query(
     'SELECT * FROM reward_events ORDER BY created_at DESC LIMIT 100'
   )).rows;

 if(path==='/v1/rewards'&&method==='GET'){
   const balance=(await c.query(
     `SELECT COALESCE(sum(points),0)::int AS points,
      count(*) FILTER (WHERE kind='spin' AND reward_day=(now() AT TIME ZONE 'Asia/Dubai')::date)::int AS spins_used,
      ((date_trunc('day', now() AT TIME ZONE 'Asia/Dubai') + interval '1 day') AT TIME ZONE 'Asia/Dubai') AS spin_reset_at
      FROM reward_events WHERE customer_id=$1`,
     [user.id]
   )).rows[0];

   return {
     enabled:settings.enabled,
     points:balance.points,
     daily_spin_limit:settings.daily_spin_limit,
     ...dailySpinStatus(settings.daily_spin_limit,balance.spins_used),
     spin_reset_at:balance.spin_reset_at,
     spin_reset_timezone:'Asia/Dubai',
     spin_max_points:settings.spin_points,
     spin_segments:spinSegments(settings.spin_points),
     spin_wheel_version:1,
     preview_only:true,
     cash_value:false
   };
 }

 if(path==='/v1/rewards/history'&&method==='GET')
   return (await c.query(
     `SELECT id,kind,points,created_at
      FROM reward_events WHERE customer_id=$1
      ORDER BY created_at DESC LIMIT 100`,
     [user.id]
   )).rows;

 if(method!=='POST'||!customer)
   throw new ApiError(405,'Method not allowed');

 if(!settings.enabled)
   throw new ApiError(503,'Rewards disabled');

 const day=(await c.query(
   "SELECT (now() AT TIME ZONE 'Asia/Dubai')::date::text AS day"
 )).rows[0].day;

 let kind:string;
 let points:number;
 let code:string|null=null;
 let wheelIndex:number|undefined;
 let wheelSegments:number[]|undefined;

 if(path==='/v1/rewards/spin'||path==='/v1/rewards/wheel-spin'){
   kind='spin';
   const used=(await c.query(
     `SELECT count(*)::int AS n FROM reward_events
      WHERE customer_id=$1 AND reward_day=$2
      AND kind='spin'`,
     [user.id,day]
   )).rows[0].n;

   if(used>=settings.daily_spin_limit)
     throw new ApiError(409,'Daily spin limit reached');

   if(path==='/v1/rewards/wheel-spin'){
     const b=await body();
     if(b.spin_wheel_version!==1)
       throw new ApiError(400,'Unsupported spin wheel version');
     if(b.spin_max_points!==settings.spin_points)
       throw new ApiError(409,'Spin settings changed. Refresh rewards.');
     wheelSegments=spinSegments(settings.spin_points);
     const selection=pickWheelSegment(wheelSegments);
     wheelIndex=selection.index;
     points=selection.points;
   }else{
     // Keep the legacy V9 endpoint compatible with older APKs.
     points=randomInt(1,settings.spin_points+1);
   }

 }else if(path==='/v1/rewards/checkin'){
   kind='checkin';
   points=settings.checkin_points;

   const used=await c.query(
     `SELECT 1 FROM reward_events WHERE customer_id=$1
      AND reward_day=$2 AND kind='checkin'`,
     [user.id,day]
   );

   if(used.rowCount)
     throw new ApiError(409,'Already checked in today');

 }else if(path==='/v1/rewards/promo'){
   kind='promo';
   const b=await body();
   code=String(b.code??'').trim().toUpperCase();

   if(!/^[A-Z0-9_-]{3,32}$/.test(code))
     throw new ApiError(400,'Invalid promo');

   const promo=(await c.query(
     `SELECT * FROM reward_promos
      WHERE code=$1 AND enabled=true
      AND expires_at>now() FOR UPDATE`,[code]
   )).rows[0];

   if(!promo)throw new ApiError(400,'Promo unavailable');

   const used=(await c.query(
     `SELECT count(*)::int AS n FROM reward_events
      WHERE promo_code=$1`,[code]
   )).rows[0].n;

   if(used>=promo.max_uses)
     throw new ApiError(409,'Promo limit reached');

   const previous=await c.query(
     `SELECT 1 FROM reward_events
      WHERE customer_id=$1 AND promo_code=$2`,
     [user.id,code]
   );

   if(previous.rowCount)
     throw new ApiError(409,'Promo already used');

   points=promo.points;
 }else{
   throw new ApiError(404,'Rewards route not found');
 }

 const event=(await c.query(
   `INSERT INTO reward_events
    (customer_id,kind,points,reward_day,promo_code)
    VALUES($1,$2,$3,$4,$5)
    RETURNING id,kind,points,created_at`,
   [user.id,kind,points,day,code]
 )).rows[0];

 await audit('rewards.preview.'+kind,event.id);

 return {...event,preview_only:true,cash_value:false,
   ...(wheelIndex===undefined?{}:{wheel_index:wheelIndex,spin_segments:wheelSegments,spin_wheel_version:1})};
}
