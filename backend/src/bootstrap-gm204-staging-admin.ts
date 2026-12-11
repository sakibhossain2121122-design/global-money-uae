// Explicit one-time owner operation for the isolated GM204 staging database.
import pg from 'pg';
import {hashPassword} from './security.ts';

async function main() {
  const raw = process.env.GM204_STAGING_OWNER_DATABASE_URL;
  const password = process.env.GM204_STAGING_ADMIN_PASSWORD;
  const email = 'pilot-admin@example.invalid';
  if (!raw || !password || password.length < 24 || password.length > 128)
    throw new Error('Dedicated staging owner URL and strong admin password required');
  const url = new URL(raw);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      url.hostname !== 'dpg-dc7ih7gn74is73bb79gg-a.ohio-postgres.render.com' ||
      (url.port && url.port !== '5432') ||
      url.pathname !== '/gm204_staging' || url.username !== 'gm204_owner_v2' ||
      url.search || url.hash)
    throw new Error('Unexpected staging database target');
  const pool = new pg.Pool({connectionString: raw, ssl: {rejectUnauthorized: true}});
  try {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const identity = (await c.query('SELECT current_database() AS db, current_user AS role, session_user AS login_role')).rows[0];
      if (identity.db !== 'gm204_staging' || identity.role !== 'gm204_owner' || identity.login_role !== 'gm204_owner_v2')
        throw new Error('Database identity mismatch');
      await c.query('SELECT pg_advisory_xact_lock($1)', [48281001]);
      const existing = await c.query("SELECT id FROM customers WHERE role='admin' OR email=$1 LIMIT 1", [email]);
      if (existing.rowCount !== 0) throw new Error('Admin or email already exists');
      const hash = await hashPassword(password);
      const inserted = await c.query("INSERT INTO customers(email,password_hash,name,role,status) VALUES($1,$2,$3,'admin','active') RETURNING id", [email,hash,'Staging Administrator']);
      await c.query('INSERT INTO audit_logs(actor_id,action,target) VALUES($1,$2,$3)', [inserted.rows[0].id,'admin.staging.bootstrap',inserted.rows[0].id]);
      await c.query('COMMIT');
      console.log('Isolated staging administrator created');
    } catch (error) {
      await c.query('ROLLBACK');
      throw error;
    } finally { c.release(); }
  } finally { await pool.end(); }
}
main().catch(() => {
  console.error('Staging bootstrap stopped; check private configuration and database identity.');
  process.exitCode = 1;
});
