import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stagingOwnerUrl,bootstrapGm204} from '../src/bootstrap-gm204-admin.ts';
const valid='postgresql://gm204_owner:synthetic-test-only@dpg-dc7ih7gn74is73bb79gg-a.ohio-postgres.render.com/gm204_staging';
test('GM204 bootstrap rejects non-staging target and connection overrides',()=>{
 assert.equal(stagingOwnerUrl(valid).pathname,'/gm204_staging');
 assert.equal(stagingOwnerUrl(valid+'?sslmode=require').username,'gm204_owner');
 for(const url of [undefined,valid.replace('/gm204_staging','/production'),valid.replace('gm204_owner:','gm_app:'),valid.replace('dpg-dc7ih7gn74is73bb79gg-a','other'),valid+'?sslmode=disable',valid+'?host=localhost',valid+'?sslmode=require&sslmode=verify-full',valid.replace('.com/','.com:1234/')])assert.throws(()=>stagingOwnerUrl(url));
});
test('GM204 bootstrap fails before connection without dedicated staging confirmation or safe credentials',async()=>{
 await assert.rejects(bootstrapGm204({DATABASE_URL:valid}));
 await assert.rejects(bootstrapGm204({GM204_OWNER_DATABASE_URL:valid}),/Explicit staging confirmation/);
 await assert.rejects(bootstrapGm204({GM204_OWNER_DATABASE_URL:valid,GM204_CONFIRM_FIRST_ADMIN:'gm204_staging',GM204_ADMIN_EMAIL:'admin@example.invalid',GM204_ADMIN_PASSWORD:'Short-pass-123!'}));
});
