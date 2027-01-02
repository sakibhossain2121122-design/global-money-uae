import {strict as assert} from 'node:assert';
import test from 'node:test';
import {verifyRegistrationPhone} from '../src/firebase-registration-phone.ts';

const staging = {
  GM265_FIREBASE_PHONE_VERIFICATION_ENABLED: 'true',
  RENDER_SERVICE_NAME: 'global-money-uae-staging-204',
  FIREBASE_PROJECT_ID: 'fixture-project'
};
const mobile = '+971500000000';
const token = 'sample.header.signature';
const claims = () => ({
  phone_number: mobile,
  auth_time: Math.floor(Date.now() / 1000),
  firebase: {sign_in_provider: 'phone'}
});

test('registration phone verification is opt-in and restricted to the staging project', async () => {
  const unexpectedVerifier = async () => { throw new Error('Called the identity provider'); };
  assert.equal(await verifyRegistrationPhone(undefined,mobile,{},unexpectedVerifier),false);
  await assert.rejects(verifyRegistrationPhone(token,mobile,{},unexpectedVerifier),{status:503});
  await assert.rejects(verifyRegistrationPhone(token,mobile,{
    ...staging,RENDER_SERVICE_NAME:'production'
  },unexpectedVerifier),{status:503});
  await assert.rejects(verifyRegistrationPhone(token,mobile,{
    ...staging,FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099'
  },unexpectedVerifier),{status:503});
});

test('registration accepts only a recently verified phone token for the submitted UAE number', async () => {
  assert.equal(await verifyRegistrationPhone(token,mobile,staging,async (value,project) => {
    assert.equal(value,token);
    assert.equal(project,staging.FIREBASE_PROJECT_ID);
    return claims();
  }),true);
  await assert.rejects(verifyRegistrationPhone(undefined,mobile,staging),{status:401});
  await assert.rejects(verifyRegistrationPhone(token,mobile,staging,async () => { throw new Error('Invalid signature'); }),{status:401});
  await assert.rejects(verifyRegistrationPhone(token,mobile,staging,async () => ({
    ...claims(),phone_number:'+971500000001'
  })),{status:401});
  await assert.rejects(verifyRegistrationPhone(token,mobile,staging,async () => ({
    ...claims(),firebase:{sign_in_provider:'password'}
  })),{status:401});
  await assert.rejects(verifyRegistrationPhone(token,mobile,staging,async () => ({
    ...claims(),auth_time:claims().auth_time - 601
  })),{status:401});
});
