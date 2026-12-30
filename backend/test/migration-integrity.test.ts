import {readInbox,markInboxRead} from '../src/customer-inbox.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import {readSupportTeam} from '../src/support-team.ts';

const adminUrl = process.env.TEST_ADMIN_DATABASE_URL;
if (!adminUrl || !['127.0.0.1','localhost'].includes(new URL(adminUrl).hostname))
  throw new Error('TEST_ADMIN_DATABASE_URL must be a disposable local PostgreSQL 17 cluster');
const admin = new pg.Pool({ connectionString: adminUrl });
const name = 'gm_integrity_' + randomUUID().replaceAll('-', '') + '_test';
const url = new URL(adminUrl); url.pathname = '/' + name;
let pool: pg.Pool;
const migrate = () => spawnSync(process.execPath, ['src/migrate.ts'], { env: { ...process.env, DATABASE_URL: url.href }, encoding: 'utf8' });
const permissions = await readFile(new URL('../sql/gm-app-permissions.sql', import.meta.url), 'utf8');
try {
  const version = (await admin.query('SHOW server_version_num')).rows[0].server_version_num;
  assert.equal(Math.floor(Number(version) / 10000), 17, 'PostgreSQL 17 required');
  console.log('PostgreSQL server_version_num:', version);
  await admin.query('CREATE DATABASE ' + name);
  pool = new pg.Pool({ connectionString: url.href });
  const reset = () => pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  const fresh = async () => { await reset(); const r = migrate(); assert.equal(r.status, 0, r.stderr); };
  await test('fresh install and repeated migration preserve data', async () => {
    await fresh();
    await pool.query("INSERT INTO customers(email,password_hash,name) VALUES('keep@example.invalid','unused','Keep')");
    assert.equal(migrate().status, 0);
    assert.equal((await pool.query('SELECT count(*) FROM customers')).rows[0].count, '1');
    assert.equal((await pool.query("SELECT count(*) FROM schema_migrations WHERE length(checksum)=64")).rows[0].count, '32');
  });
  await test('unknown schema and legacy unchecksummed records require review', async () => {
    await reset(); await pool.query("CREATE TABLE legacy_data(value text); INSERT INTO legacy_data VALUES('preserve')");
    assert.match(migrate().stderr, /explicit review/);
    assert.equal((await pool.query('SELECT value FROM legacy_data')).rows[0].value, 'preserve');
    await reset(); await pool.query("CREATE TABLE schema_migrations(version text PRIMARY KEY); INSERT INTO schema_migrations VALUES('001')");
    assert.match(migrate().stderr, /explicit owner review/);
    assert.equal((await pool.query('SELECT * FROM schema_migrations')).rows.length, 1);
    assert.equal((await pool.query("SELECT count(*) FROM information_schema.columns WHERE table_name='schema_migrations' AND column_name='checksum'")).rows[0].count, '0');
  });
  await test('tampered checksum and unknown versions fail closed', async () => {
    await fresh(); await pool.query("UPDATE schema_migrations SET checksum=repeat('0',64) WHERE version='001'");
    assert.match(migrate().stderr, /checksum mismatch/);
    await fresh(); await pool.query("INSERT INTO schema_migrations VALUES('999',repeat('a',64))");
    assert.match(migrate().stderr, /Unsupported migration history/);
  });
  await test('missing tables, columns, constraints, indexes, triggers and changed function detected', async () => {
    for (const sql of [
      'DROP TABLE service_request_events',
      'ALTER TABLE customers DROP COLUMN name',
      'ALTER TABLE service_requests DROP CONSTRAINT service_requests_status_check',
      'DROP INDEX service_customer_idempotency',
      'ALTER TABLE ledger_entries DISABLE TRIGGER posting_disabled',
      "CREATE OR REPLACE FUNCTION deny_posting() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$"
    ]) {
      await fresh(); await pool.query(sql);
      assert.match(migrate().stderr, /Schema integrity mismatch/, sql);
      assert.equal((await pool.query('SELECT count(*) FROM schema_migrations')).rows[0].count, '32');
    }
  });
  await test('gm_app permissions are idempotent, remove stale column grants and deny privilege escalation', async () => {
    await fresh(); await pool.query(permissions); await pool.query('GRANT UPDATE(role) ON customers TO gm_app; GRANT UPDATE(role) ON customers TO PUBLIC');
    await pool.query(permissions); await pool.query(permissions);
    const runtimeUrl = new URL(url); runtimeUrl.username = 'gm_app';
    // The application and migration-owner passwords are distinct in CI.
    runtimeUrl.password = new URL(process.env.TEST_RUNTIME_DATABASE_URL ?? url.href).password;
    const app = new pg.Pool({ connectionString: runtimeUrl.href });
    try {
      assert.equal((await app.query('SELECT current_user')).rows[0].current_user, 'gm_app');
      await app.query("INSERT INTO customers(email,password_hash,name) VALUES('app@example.invalid','hash','App')");
      await app.query("UPDATE customers SET name='Updated' WHERE email='app@example.invalid'");
      await app.query("INSERT INTO audit_logs(action) VALUES('test.append')");
      const first=(await app.query("SELECT id FROM customers WHERE email='app@example.invalid'")).rows[0].id;
      const second=(await app.query("INSERT INTO customers(email,password_hash,name) VALUES('other@example.invalid','hash','Other') RETURNING id")).rows[0].id;
      const tutorials=(await app.query('SELECT key,enabled FROM tutorial_videos ORDER BY key')).rows;
      assert.deepEqual(tutorials.map(t=>t.key),['account_opening','add_money','send_money']);
      assert.ok(tutorials.every(t=>!t.enabled));
      await app.query("UPDATE tutorial_videos SET video_url='https://media.example.com/add-money.mp4',enabled=true WHERE key='add_money'");
      await assert.rejects(()=>app.query("UPDATE tutorial_videos SET video_url=NULL WHERE key='add_money'"),/check constraint/);
      await assert.rejects(()=>app.query('DELETE FROM tutorial_videos'),/permission denied/);
      await assert.rejects(()=>app.query("UPDATE tutorial_videos SET key='send_money' WHERE key='add_money'"),/permission denied/);
      // Migration 031: least-privilege preview rewards, including row-lock permissions.
      const settings=(await app.query('SELECT enabled FROM reward_settings WHERE id=true FOR UPDATE')).rows[0];
      assert.equal(settings.enabled,false);
      await app.query('UPDATE reward_settings SET enabled=true WHERE id=true');
      await app.query("INSERT INTO reward_promos(code,points,enabled,expires_at,max_uses) VALUES('SAMPLE-031',5,true,now()+interval '1 day',2)");
      assert.equal((await app.query("SELECT code FROM reward_promos WHERE code='SAMPLE-031' FOR UPDATE")).rows[0].code,'SAMPLE-031');
      await app.query("INSERT INTO reward_events(customer_id,kind,points,reward_day,promo_code) VALUES($1,'promo',5,current_date,'SAMPLE-031')",[first]);
      await assert.rejects(()=>app.query("INSERT INTO reward_events(customer_id,kind,points,reward_day,promo_code) VALUES($1,'promo',5,current_date,'SAMPLE-031')",[first]),/duplicate key/);
      await app.query("INSERT INTO reward_events(customer_id,kind,points,reward_day) VALUES($1,'checkin',5,current_date)",[first]);
      await assert.rejects(()=>app.query("INSERT INTO reward_events(customer_id,kind,points,reward_day) VALUES($1,'checkin',5,current_date)",[first]),/duplicate key/);
      await assert.rejects(()=>app.query('UPDATE reward_events SET points=100'),/permission denied/);
      await assert.rejects(()=>app.query('DELETE FROM reward_events'),/permission denied/);
      await assert.rejects(()=>app.query('DELETE FROM reward_promos'),/permission denied/);
      await app.query('UPDATE reward_settings SET enabled=false WHERE id=true');
      const invite='https://chat.whatsapp.com/FixtureGroupA123456789';
      await app.query("INSERT INTO customer_private_support_group(customer_id,invite_url,welcome_message,active) VALUES($1,$2,'Private welcome',true)",[first,invite]);
      await assert.rejects(() => app.query("INSERT INTO customer_private_support_group(customer_id,invite_url,active) VALUES($1,$2,true)",[second,invite]), /duplicate key/);
      const connection=await app.connect();
      try{
        const customer={id:first,role:'customer'};
        const other={id:second,role:'customer'};
        const administrator={id:first,role:'admin'};
        const message=(await connection.query("INSERT INTO customer_announcements(customer_id,message) VALUES($1,'Sample notification') RETURNING id",[first])).rows[0].id;
        assert.equal((await readInbox(connection,customer)).length,1);
        assert.deepEqual(await readInbox(connection,other),[]);
        await assert.rejects(()=>readInbox(connection,administrator),/Customer required/);
        await assert.rejects(()=>markInboxRead(connection,other,message),/Notification not found/);
        const read=await markInboxRead(connection,customer,message);
        assert.ok(read.read_at);
        assert.deepEqual(await markInboxRead(connection,customer,message),read);
        await assert.rejects(()=>connection.query("UPDATE customer_announcements SET message='tampered' WHERE id=$1",[message]),/permission denied/);
        await assert.rejects(()=>connection.query("DELETE FROM customer_announcements WHERE id=$1",[message]),/permission denied/);
        assert.deepEqual(await readSupportTeam(connection,customer,null),{officers:[],group_url:null,welcome_message:''});
        for(const [i,role] of ['administrator','relationship_manager','accounts_officer'].entries()){
          await connection.query("INSERT INTO customer_support_team(customer_id,officer_role,officer_name,whatsapp_number,active) VALUES($1,$2,'Sample officer',$3,true)",[first,role,'+1000000000'+i]);
        }
        const mine=await readSupportTeam(connection,customer,null);
        assert.equal('group_url' in mine && mine.group_url,invite);
        assert.equal(mine.officers.length,3);
        assert.equal(mine.officers.some(o=>Object.hasOwn(o,'whatsapp_number')),false);
        assert.deepEqual(await readSupportTeam(connection,other,null),{officers:[],group_url:null,welcome_message:''});
        await assert.rejects(() => readSupportTeam(connection,other,first),/Customer access required/);
        const setup=await readSupportTeam(connection,administrator,first);
        assert.equal('group' in setup && setup.group?.invite_url,invite);
        assert.equal(setup.officers.length,3);
        await assert.rejects(() => readSupportTeam(connection,administrator,null),/Invalid input/);
        await assert.rejects(() => connection.query("UPDATE customer_support_team SET whatsapp_number='+10000000000' WHERE customer_id=$1 AND officer_role='accounts_officer'",[first]),/duplicate key/);
        await connection.query("UPDATE customer_support_team SET active=false WHERE customer_id=$1 AND officer_role='accounts_officer'",[first]);
        const hidden=await readSupportTeam(connection,customer,null);
        assert.equal('group_url' in hidden && hidden.group_url,null);
        assert.equal('welcome_message' in hidden && hidden.welcome_message,'');
        await assert.rejects(() => connection.query('DELETE FROM customer_private_support_group WHERE customer_id=$1',[first]),/permission denied/);
      }finally{connection.release();}

      for (const sql of [
        "UPDATE customers SET role='admin'", 'DELETE FROM audit_logs', "UPDATE audit_logs SET action='tampered'", 'TRUNCATE audit_logs',
        'DELETE FROM service_request_events', 'TRUNCATE service_request_events',
        'CREATE TABLE public.forbidden(id int)', 'ALTER TABLE customers ADD COLUMN forbidden int',
        'ALTER TABLE ledger_entries DISABLE TRIGGER posting_disabled',
        "INSERT INTO ledger_journals(idempotency_key) VALUES('forbidden')", 'DELETE FROM ledger_entries',
        "INSERT INTO transactions(customer_id) SELECT id FROM customers LIMIT 1", 'DELETE FROM schema_migrations'
      ]) await assert.rejects(() => app.query(sql), /permission denied|must be owner/, sql);
      assert.equal((await pool.query('SELECT action FROM audit_logs')).rows[0].action, 'test.append');
      assert.equal((await pool.query('SELECT count(*) FROM ledger_journals')).rows[0].count, '0');
    } finally { await app.end(); }
    // Even an owner cannot accidentally post through ordinary SQL.
    await assert.rejects(() => pool.query("INSERT INTO ledger_journals(idempotency_key) VALUES('owner-denial')"), /Service not yet available/);
    await assert.rejects(() => pool.query('DELETE FROM ledger_entries'), /Service not yet available/);
    assert.equal(migrate().status, 0, 'ACL changes do not change structural signature');
  });
} finally {
  await pool!?.end();
  await admin.query('DROP DATABASE IF EXISTS ' + name + ' WITH (FORCE)');
  await admin.end();
}
