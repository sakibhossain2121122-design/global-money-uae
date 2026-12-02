import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateStagingAdminTarget, assertStagingIdentity } from '../src/bootstrap-admin.ts';

const target = 'postgresql://gm204_owner:fixture-not-a-secret@dpg-dc7ih7gn74is73bb79gg-a.ohio-postgres.render.com:5432/gm204_staging';

test('exact staging target accepted; TLS options cannot override verification', () => {
  assert.equal(validateStagingAdminTarget(target + '?sslmode=require'), target);
  assert.equal(validateStagingAdminTarget(target), target);
});
test('reject wrong host, database, role, port, and unsafe parameters', () => {
  for (const bad of [
    target.replace('gm204_staging', 'production'),
    target.replace('gm204_owner', 'gm_app'),
    target.replace('dpg-dc7ih7gn74is73bb79gg-a.ohio-postgres.render.com', 'other.example'),
    target.replace(':5432/', ':5433/'),
    target + '?sslmode=disable',
    target + '?sslmode=require&sslmode=disable',
    target + '?host=other.example',
    target + '?sslmode=require&options=-crole%3Dadmin',
    target.replace('fixture-not-a-secret', ''),
  ]) assert.throws(() => validateStagingAdminTarget(bad));
});
test('reject non-staging actual database identity', () => {
  assert.doesNotThrow(() => assertStagingIdentity({ database_name: 'gm204_staging', role_name: 'gm204_owner' }));
  for (const row of [undefined, { database_name: 'production', role_name: 'gm204_owner' }, { database_name: 'gm204_staging', role_name: 'gm_app' }]) {
    assert.throws(() => assertStagingIdentity(row));
  }
});
