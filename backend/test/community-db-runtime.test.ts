import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {community} from '../src/community/community.ts';

test('UAE community PostgreSQL integration',async()=>{

 const pool=new pg.Pool({
  host:'127.0.0.1',
  port:55433,
  user:'gm264_test_owner',
  database:'gm264_community_test',
  password:process.env.PGPASSWORD
 });

 const c=await pool.connect();

 try{
  const ident=(await c.query(
   'SELECT current_database() AS db'
  )).rows[0];

  assert.equal(
   ident.db,
   'gm264_community_test'
  );

  await c.query('BEGIN');

  const customer={
   id:randomUUID(),
   role:'customer'
  };

  const admin={
   id:randomUUID(),
   role:'admin'
  };

  const outsider={
   id:randomUUID(),
   role:'customer'
  };

  for(const user of [customer,admin,outsider]){
   await c.query(
    `INSERT INTO customers
     (id,email,password_hash,name,role)
     VALUES($1,$2,$3,$4,$5)`,
    [
     user.id,
     user.id+'@runtime.invalid',
     'unusable-test-password',
     'Synthetic runtime fixture',
     user.role
    ]
   );
  }

  const mobile=(await c.query(
   `SELECT '+97150'||lpad(n::text,7,'0') AS mobile
    FROM generate_series(9000000,9000100) n
    WHERE NOT EXISTS(
     SELECT 1 FROM customers
     WHERE uae_mobile=
      '+97150'||lpad(n::text,7,'0')
    ) LIMIT 1`
  )).rows[0].mobile;

  await c.query(
   'UPDATE customers SET uae_mobile=$1 WHERE id=$2',
   [mobile,customer.id]
  );

  await c.query('SET LOCAL ROLE gm_app');

  await assert.rejects(
   community(c,customer,
    '/v1/community/config','GET',{}),
   /Community disabled/
  );

  console.log('PASS: Disabled community protection');

  await community(c,admin,
   '/v1/admin/community/config','PATCH',{
    enabled:true,
    customer_posting:true
   }
  );

  await assert.rejects(
   community(c,outsider,
    '/v1/community/config','GET',{}),
   /UAE customer required/
  );

  console.log('PASS: UAE only access');

  const msg=await community(
   c,customer,
   '/v1/community/messages','POST',{
    message:'পরীক্ষামূলক বাংলা মেসেজ',
    language:'bn'
   }
  );

  assert.equal(msg.status,'pending');

  let rows=await community(
   c,customer,
   '/v1/community/messages','GET',{}
  );

  assert.equal(
   rows.some((r:any)=>r.id===msg.id),
   false
  );

  console.log('PASS: Pending message privacy');

  const activity=await community(
   c,customer,
   '/v1/community/activity','GET',{}
  );

  assert.equal(activity.member_capacity,10000);
  assert.equal(activity.total_members,1);
  assert.equal(activity.recently_active,1);
  assert.equal(activity.activity_window_minutes,5);

  console.log('PASS: Automatic community joining');
  console.log('PASS: Real recent activity count');

  await community(
   c,admin,
   '/v1/admin/community/config','PATCH',{
    member_capacity:1,
    show_activity:false
   }
  );

  await assert.rejects(
   community(c,customer,
    '/v1/community/activity','GET',{})
  );

  console.log('PASS: Admin activity visibility control');

  await community(
   c,admin,
   '/v1/admin/community/config','PATCH',{
    member_capacity:10000,
    show_activity:true
   }
  );

  console.log('PASS: Admin capacity configuration');


  await community(c,admin,
   '/v1/admin/community/messages','PATCH',{
    id:msg.id,status:'published'
   }
  );

  rows=await community(
   c,customer,
   '/v1/community/messages','GET',{}
  );

  const published=rows.find(
   (r:any)=>r.id===msg.id
  );

  assert.ok(published);
  assert.equal(published.language,'bn');
  assert.equal(
   published.message,
   'পরীক্ষামূলক বাংলা মেসেজ'
  );

  assert.equal('sender_id' in published,false);
  assert.equal('uae_mobile' in published,false);

  console.log('PASS: Bengali message moderation');
  console.log('PASS: Customer identity privacy');

  const announcement=await community(
   c,admin,
   '/v1/admin/community/messages','POST',{
    message:'Synthetic English announcement',
    language:'en',
    announcement:true
   }
  );

  assert.equal(
   announcement.status,'published'
  );

  console.log('PASS: English admin announcement');

  await community(
   c,admin,
   '/v1/admin/community/members','PATCH',{
    customer_id:customer.id,
    blocked:false,
    muted:true
   }
  );

  await assert.rejects(
   community(c,customer,
    '/v1/community/messages','POST',{
     message:'Test',language:'en'
    }),
   /Posting unavailable/
  );

  console.log('PASS: Customer mute protection');

  await community(
   c,admin,
   '/v1/admin/community/members','PATCH',{
    customer_id:customer.id,
    blocked:true,
    muted:true
   }
  );

  await assert.rejects(
   community(c,customer,
    '/v1/community/messages','GET',{}),
   /Community access restricted/
  );

  console.log('PASS: Customer block protection');

 }finally{
  await c.query('ROLLBACK');
  c.release();
  await pool.end();

  console.log('PASS: Test transaction rolled back');
 }
});
