import test from 'node:test';
import assert from 'node:assert/strict';
import {tutorialHosts,tutorialUrl,tutorialUpdate,publicTutorials} from '../src/tutorial-config.ts';

const hosts=tutorialHosts('media.example.com, tutorials.example.org');
test('Only exact allowlisted HTTPS MP4 hosts are accepted',()=>{
 assert.equal(tutorialUrl('https://media.example.com/add-money.mp4',hosts),'https://media.example.com/add-money.mp4');
 for(const url of [
  'http://media.example.com/a.mp4','https://evil.example.com/a.mp4',
  'https://media.example.com.evil.example/a.mp4','https://user:password@media.example.com/a.mp4',
  'https://media.example.com:8443/a.mp4','https://media.example.com/a.mp4?token=secret',
  'https://media.example.com/a.mp4#secret','https://media.example.com/a.html',
  'https://127.0.0.1/a.mp4','file:///data/a.mp4'
 ])assert.throws(()=>tutorialUrl(url,hosts),TypeError);
 assert.throws(()=>tutorialUrl('https://media.example.com/a.mp4',tutorialHosts(undefined)),TypeError);
});
test('Only the three tutorial types can be configured and enabled videos need a URL',()=>{
 assert.deepEqual(tutorialUpdate({key:'add_money',video_url:'https://media.example.com/add-money.mp4',enabled:true},hosts),{key:'add_money',video_url:'https://media.example.com/add-money.mp4',enabled:true});
 assert.deepEqual(tutorialUpdate({key:'account_opening',video_url:null,enabled:false},hosts),{key:'account_opening',video_url:null,enabled:false});
 for(const body of [
  {key:'unknown',video_url:null,enabled:false},
  {key:'add_money',video_url:null,enabled:true},
  {key:'send_money',video_url:null,enabled:false,role:'admin'},
  {key:'send_money',video_url:null,enabled:'true'}
 ])assert.throws(()=>tutorialUpdate(body,hosts),TypeError);
});
test('Public response omits disabled, unknown, untrusted or malformed videos',()=>{
 assert.deepEqual(publicTutorials([
  {key:'add_money',video_url:'https://media.example.com/a.mp4',enabled:true},
  {key:'send_money',video_url:'https://media.example.com/b.mp4',enabled:false},
  {key:'account_opening',video_url:'https://evil.example.com/c.mp4',enabled:true},
  {key:'unknown',video_url:'https://media.example.com/d.mp4',enabled:true}
 ],hosts),[{key:'add_money',video_url:'https://media.example.com/a.mp4'}]);
});
