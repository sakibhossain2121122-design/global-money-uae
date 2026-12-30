import assert from 'node:assert/strict';
import {test} from 'node:test';
import {publicPreviewText} from '../src/firebase/public-preview-text.ts';
test('short English and Bengali public test notices',()=>{
 assert.equal(publicPreviewText(' Welcome to Premier Preview. '),'Welcome to Premier Preview.');
 assert.equal(publicPreviewText('স্বাগতম, আপনার সাপোর্ট টিম প্রস্তুত।'),'স্বাগতম, আপনার সাপোর্ট টিম প্রস্তুত।');
});
test('reject obvious sensitive identifiers, links and oversized text',()=>{
 for(const value of ['',null,42,'PIN 1234','১২৩৪','name@example.invalid','https://example.invalid','www.example.invalid','Line\nBreak','x'.repeat(141)])assert.equal(publicPreviewText(value),null);
});
