import type {PoolClient} from 'pg';
import {ApiError,uuid} from '../security.ts';

type User={id:string;role:string};

function clean(value:unknown,max:number){
 if(typeof value!=='string')
  throw new ApiError(400,'Text required');

 const result=value.trim();

 if(!result || result.length>max)
  throw new ApiError(400,'Invalid text length');

 return result;
}

export async function community(
 c:PoolClient,
 user:User,
 path:string,
 method:string|undefined,
 b:Record<string,unknown>
){
 const admin=path.startsWith('/v1/admin/');
 const route=path.replace('/v1/admin/','/v1/');

 if(admin && user.role!=='admin')
  throw new ApiError(403,'Admin required');

 if(!admin && user.role!=='customer')
  throw new ApiError(403,'Customer required');

 const cfg=(await c.query(
  'SELECT * FROM uae_community_settings WHERE id=true FOR UPDATE'
 )).rows[0];

 if(!cfg)
  throw new ApiError(503,'Community unavailable');

 if(!admin){
  const account=(await c.query(
   `SELECT id FROM customers
    WHERE id=$1 AND role='customer'
    AND status='active'
    AND uae_mobile ~ '^[+]9715[024568][0-9]{7}$'`,
   [user.id]
  )).rows[0];

  if(!account)
   throw new ApiError(403,'UAE customer required');

  const member=(await c.query(
   `SELECT blocked,muted
    FROM uae_community_members
    WHERE customer_id=$1`,
   [user.id]
  )).rows[0];

  if(member?.blocked)
   throw new ApiError(403,'Community access restricted');

  if(!cfg.enabled)
   throw new ApiError(503,'Community disabled');

  if(route==='/v1/community/messages' &&
     method==='POST'){
   if(!cfg.customer_posting || member?.muted)
    throw new ApiError(403,'Posting unavailable');
  }
 }

 if(route==='/v1/community/config'){
  if(method==='GET')return cfg;

  if(admin && method==='PATCH'){
   const keys=[
    'enabled','customer_posting',
    'moderation_required',
    'name_en','name_bn',
    'welcome_en','welcome_bn'
   ];

   for(const key of Object.keys(b)){
    if(!keys.includes(key))
     throw new ApiError(400,'Invalid setting');
   }

   for(const key of keys){
    if(b[key]===undefined)continue;

    const value=[
     'enabled','customer_posting',
     'moderation_required'
    ].includes(key)
     ? b[key]:clean(b[key],500);

    if(['enabled','customer_posting',
        'moderation_required'].includes(key)
       && typeof value!=='boolean')
     throw new ApiError(400,'Boolean required');

    await c.query(
     `UPDATE uae_community_settings
      SET ${key}=$1,updated_at=now()
      WHERE id=true`,
     [value]
    );
   }

   return {ok:true};
  }
 }

 if(route==='/v1/community/messages'){
  if(method==='GET'){
   return (await c.query(
    `SELECT id,sender_type,language,message,
     announcement,status,created_at
     FROM uae_community_messages
     WHERE ($1::boolean OR status='published')
     ORDER BY created_at DESC,id DESC
     LIMIT 100`,
    [admin]
   )).rows.reverse();
  }

  if(method==='POST'){
   const message=clean(b.message,2000);

   if(b.language!=='en' && b.language!=='bn')
    throw new ApiError(400,'Invalid language');

   const recent=await c.query(
    `SELECT count(*)::int AS total
     FROM uae_community_messages
     WHERE sender_id=$1
     AND created_at>now()-interval '1 minute'`,
    [user.id]
   );

   if(recent.rows[0].total>=5)
    throw new ApiError(429,'Try again later');

   const status=admin
    ?'published'
    :'pending';

   const r=await c.query(
    `INSERT INTO uae_community_messages
     (sender_id,sender_type,language,message,
      status,announcement)
     VALUES($1,$2,$3,$4,$5,$6)
     RETURNING id,status,created_at`,
    [
     user.id,
     admin?'admin':'customer',
     b.language,
     message,
     status,
     admin && b.announcement===true
    ]
   );

   return r.rows[0];
  }

  if(admin && method==='PATCH'){
   const id=uuid(b.id);

   if(!['published','rejected','hidden']
       .includes(String(b.status)))
    throw new ApiError(400,'Invalid moderation status');

   const r=await c.query(
    `UPDATE uae_community_messages
     SET status=$1 WHERE id=$2
     RETURNING id,status`,
    [b.status,id]
   );

   if(!r.rowCount)
    throw new ApiError(404,'Message not found');

   return r.rows[0];
  }
 }

 if(admin && route==='/v1/community/members'){
  if(method==='GET'){
   return (await c.query(
    `SELECT customer_id,blocked,muted,joined_at
     FROM uae_community_members
     ORDER BY joined_at DESC LIMIT 100`
   )).rows;
  }

  if(method==='PATCH'){
   const id=uuid(b.customer_id);

   if(typeof b.blocked!=='boolean' ||
      typeof b.muted!=='boolean')
    throw new ApiError(400,'Boolean required');

   const eligible=await c.query(
    `SELECT id FROM customers
     WHERE id=$1 AND role='customer'
     AND uae_mobile ~ '^[+]9715[024568][0-9]{7}$'`,
    [id]
   );

   if(!eligible.rowCount)
    throw new ApiError(404,'UAE customer not found');

   await c.query(
    `INSERT INTO uae_community_members
     (customer_id,blocked,muted)
     VALUES($1,$2,$3)
     ON CONFLICT(customer_id) DO UPDATE
     SET blocked=EXCLUDED.blocked,
         muted=EXCLUDED.muted`,
    [id,b.blocked,b.muted]
   );

   return {ok:true};
  }
 }

 throw new ApiError(405,'Unsupported community request');
}
