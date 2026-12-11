import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {validateUploadedDocument} from '../src/preview-documents.ts';

for(const slot of ['passport','id_front','id_back']){
 test(`Preview upload: ${slot}`,()=>{
  const bytes=fs.readFileSync(
   `fixtures/preview-kyc/${slot}.pdf`
  );
  const result=validateUploadedDocument(
   bytes.toString('base64'),
   'application/pdf'
  );
  assert.deepEqual(result.bytes,bytes);
  assert.equal(result.sha256.length,64);
 });
}

test('Reject invalid file encoding',()=>{
 assert.throws(()=>validateUploadedDocument(
  'invalid%%%','application/pdf'
 ));
});

test('Reject incorrect MIME type',()=>{
 const bytes=fs.readFileSync(
  'fixtures/preview-kyc/passport.pdf'
 );
 assert.throws(()=>validateUploadedDocument(
  bytes.toString('base64'),'image/png'
 ));
});

test('Reject oversized document',()=>{
 const bytes=Buffer.alloc(5242881);
 assert.throws(()=>validateUploadedDocument(
  bytes.toString('base64'),'application/pdf'
 ));
});
