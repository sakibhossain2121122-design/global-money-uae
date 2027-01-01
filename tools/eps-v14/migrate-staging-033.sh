#!/usr/bin/env bash
set -euo pipefail
umask 077

validate_owner_url() {
  GM204_COPIED_VALUE="$1" node --input-type=module - <<'VALIDATE'
const expectedInstance = 'dpg-dc7ih7gn74is73bb79gg';
const copied = process.env.GM204_COPIED_VALUE.trim();
const quoted = /^(?:psql\s+)?(['"])(postgres(?:ql)?:\/\/[^\r\n]+)\1$/i.exec(copied);
const input = quoted?.[2] ?? copied;

function fail(message) {
  console.error(message);
  process.exit(1);
}

let target;
let username;
let database;
try {
  target = new URL(input);
  username = decodeURIComponent(target.username);
  database = decodeURIComponent(target.pathname);
} catch {
  fail('Copy the complete External Database URL from Render Connect.');
}
if (!['postgres:', 'postgresql:'].includes(target.protocol)) {
  fail('Copy External Database URL from Connect. It begins with postgresql:// or postgres://.');
}
if (database !== '/gm204_staging') fail('This URL does not select the gm204_staging database.');
const host = target.hostname.toLowerCase();
const instanceLabel = host.split('.')[0];
if (!host.endsWith('.render.com')) fail('Choose the External Database URL. An internal hostname cannot be used from Termux.');
if (instanceLabel !== expectedInstance && instanceLabel !== `${expectedInstance}-a`) {
  fail('Open the gm204-staging-db page in Render and copy that instance’s External Database URL.');
}
if (!['gm204_owner', 'gm204_owner_v2'].includes(username)) {
  fail('This URL uses a non-owner login. Copy the owner connection URL from the database page.');
}
if (!target.password) fail('Copy the complete owner URL, including its hidden password.');
if (target.port && target.port !== '5432') fail('Choose the direct External Database URL, port 5432.');
target.username = username;
target.pathname = database;
target.search = '';
target.hash = '';
target.searchParams.set('sslmode', 'verify-full');
process.stdout.write(target.href);
VALIDATE
}

while true; do
  IFS= read -r -s -p 'Paste the Render External Database URL for gm204-staging-db: ' staging_owner_url
  printf '\n'
  if staging_owner_url="$(validate_owner_url "$staging_owner_url")"; then
    break
  fi
  printf '%s\n' 'Copy the correct value and try again, or press Ctrl+C to stop.'
done

work_dir="$(mktemp -d)"
trap 'rm -rf -- "$work_dir"' EXIT
version="55fba717824a52d49278cd7afd53ca9866e52f17"
archive="https://codeload.github.com/sakibhossain2121122-design/global-money-uae/tar.gz/$version"

printf '%s\n' 'Downloading the deployed staging source…'
curl -fsSL --retry 2 --max-time 120 "$archive" -o "$work_dir/source.tar.gz"
tar -xzf "$work_dir/source.tar.gz" -C "$work_dir" --strip-components=1
cd "$work_dir/backend"
npm ci --ignore-scripts --omit=dev --no-audit --no-fund

GM204_MIGRATION_URL="$staging_owner_url" node --input-type=module - <<'JS'
import { spawnSync } from 'node:child_process';
import pg from 'pg';

async function main() {
  const { GM204_MIGRATION_URL: connectionString, ...env } = process.env;
  delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  delete env.NODE_TLS_REJECT_UNAUTHORIZED;
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10000 });
  try {
    await client.connect();
  } catch {
    throw new Error('Could not authenticate to the staging database with verified TLS.');
  }

  try {
    const { rows: [preflight] } = await client.query(`SELECT current_database() AS db,
      current_user AS role, current_setting('transaction_read_only') AS read_only,
      has_schema_privilege(current_user,'public','CREATE') AS can_create,
      has_table_privilege(current_user,'public.schema_migrations','INSERT') AS can_register,
      (SELECT max(version) FROM public.schema_migrations) AS version`);
    if (preflight.db !== 'gm204_staging' || preflight.read_only !== 'off' || !preflight.can_create ||
        !preflight.can_register || !['gm204_owner','gm204_owner_v2'].includes(preflight.role) ||
        !['032','033'].includes(preflight.version)) {
      throw new Error('Staging database owner or migration version did not pass verification.');
    }

    const migration = spawnSync(process.execPath, ['src/migrate.ts'], {
      env: { ...env, DATABASE_URL: connectionString }, encoding: 'utf8'
    });
    if (migration.status !== 0) {
      const known = [
        'Schema integrity mismatch; explicit review required',
        'Unsupported migration history or checksum mismatch; explicit review required'
      ].find(message => migration.stderr?.includes(message));
      throw new Error(known ?? 'Migration stopped. The database changes were rolled back.');
    }

    await client.query(`BEGIN;
      GRANT SELECT ON public.eps_sandbox_top_ups TO gm_app;
      GRANT INSERT (customer_id,request_key,merchant_reference,amount_aed_minor,amount_bdt_minor)
        ON public.eps_sandbox_top_ups TO gm_app;
      GRANT UPDATE (state,checkout_url,eps_payment_reference) ON public.eps_sandbox_top_ups TO gm_app;
      COMMIT;`);
    const { rows: [result] } = await client.query(`SELECT
      EXISTS(SELECT 1 FROM public.schema_migrations WHERE version='033') AS migrated,
      has_table_privilege('gm_app','public.eps_sandbox_top_ups','SELECT') AND
      has_column_privilege('gm_app','public.eps_sandbox_top_ups','request_key','INSERT') AND
      has_column_privilege('gm_app','public.eps_sandbox_top_ups','state','UPDATE') AS runtime_ready`);
    if (!result.migrated || !result.runtime_ready) throw new Error('Migration or staging app grants are incomplete.');
    console.log('PASS: gm204_staging migration 033 and staging app permissions verified.');
  } finally {
    await client.end();
  }
}

main().catch(error => {
  console.error(error?.code ? `Staging database operation failed (${error.code}).` : error.message);
  process.exitCode = 1;
});
JS
