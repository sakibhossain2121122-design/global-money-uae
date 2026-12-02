
import pg from 'pg';
import { hashPassword } from './security.ts';

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function validateStagingAdminTarget(raw: string): string {
  const url = new URL(raw);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      url.hostname !== 'dpg-dc7ih7gn74is73bb79gg-a.ohio-postgres.render.com' ||
      url.pathname !== '/gm204_staging' ||
      url.username !== 'gm204_owner' ||
      (url.port !== '' && url.port !== '5432') ||
      !url.password || url.hash ||
      [...url.searchParams.keys()].some(key => key !== 'sslmode') ||
      url.searchParams.getAll('sslmode').length > 1 ||
      (url.searchParams.has('sslmode') && !['require', 'verify-full'].includes(url.searchParams.get('sslmode') ?? ''))) {
    throw new Error('Staging admin database target rejected');
  }
  // Do not allow URL parameters to override verified TLS.
  url.search = '';
  return url.toString();
}

export function assertStagingIdentity(row: { database_name?: string; role_name?: string } | undefined) {
  if (row?.database_name !== 'gm204_staging' || row?.role_name !== 'gm204_owner') {
    throw new Error('Staging admin database identity rejected');
  }
}

const { Pool } = pg;

async function main() {
  const url = process.env.GM204_STAGING_ADMIN_DATABASE_URL;
  const email = process.env.GM204_STAGING_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.GM204_STAGING_ADMIN_PASSWORD;
  const name = process.env.GM204_STAGING_ADMIN_NAME?.trim() || 'Administrator';

  if (!url || !email || !password) {
    throw new Error('Required admin configuration is missing');
  }

  if (!email.endsWith('.invalid')) throw new Error('Staging sample admin email must use .invalid');
  if (password.length < 24 || password.length > 128) {
  throw new Error('Admin password must be 24-128 characters');
  }
  

  const pool = new Pool({
  connectionString: validateStagingAdminTarget(url),
  ssl: {
    rejectUnauthorized: true,
  },
});
  const client = await pool.connect();

  try {
    const identity = await client.query('SELECT current_database() AS database_name, current_user AS role_name');
    assertStagingIdentity(identity.rows[0]);
    await client.query('BEGIN');

    await client.query(
      'SELECT pg_advisory_xact_lock($1)',
      [48281001]
    );

    const existing = await client.query(
      "SELECT id FROM customers WHERE role = 'admin' LIMIT 1"
    );

    if (existing.rowCount !== 0) {
      throw new Error('An administrator already exists');
    }

    const duplicate = await client.query(
      'SELECT id FROM customers WHERE email = $1',
      [email]
    );

    if (duplicate.rowCount !== 0) {
      throw new Error('Email already registered');
    }

    const passwordHash = await hashPassword(password);

    await client.query(
      `INSERT INTO customers
       (email, password_hash, name, role, status)
       VALUES ($1, $2, $3, 'admin', 'active')`,
      [email, passwordHash, name]
    );

    await client.query('COMMIT');
    console.log('First administrator created successfully');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error('Staging administrator bootstrap failed; no success confirmed');
    process.exitCode = 1;
  });
}
