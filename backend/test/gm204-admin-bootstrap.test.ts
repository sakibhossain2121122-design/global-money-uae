import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script = fileURLToPath(new URL('../src/bootstrap-gm204-staging-admin.ts', import.meta.url));
const host = 'dpg-dc7ih7gn74is73bb79gg-a.ohio-postgres.render.com';
const base = 'postgresql://gm204_owner_v2:fixture@' + host + '/gm204_staging';
const fixture = 'fixture-only-password-for-tests';
for (const [label, url, password] of [
  ['missing URL', '', fixture],
  ['missing password', base, ''],
  ['weak password', base, 'short'],
  ['wrong host', base.replace(host, 'localhost'), fixture],
  ['wrong DB', base.replace('/gm204_staging', '/production'), fixture],
  ['runtime role', base.replace('gm204_owner_v2', 'gm_app'), fixture],
  ['old owner credential', base.replace('gm204_owner_v2', 'gm204_owner'), fixture],
  ['TLS override', base + '?sslmode=disable', fixture],
  ['wrong port', base.replace(host, host + ':5433'), fixture],
] as const) {
  test('bootstrap rejects ' + label + ' before connecting', () => {
    const result = spawnSync(process.execPath, [script], {
      env: {...process.env, GM204_STAGING_OWNER_DATABASE_URL: url, GM204_STAGING_ADMIN_PASSWORD: password},
      encoding: 'utf8', timeout: 5000,
    });
    assert.equal(result.error, undefined);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Staging bootstrap stopped/);
    assert.ok(!result.stdout.includes('created'));
    assert.ok(!result.stderr.includes(fixture));
  });
}
