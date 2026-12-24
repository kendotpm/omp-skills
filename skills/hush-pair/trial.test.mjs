import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, sign} from 'node:crypto';
import {reviewRelay} from './review-relay.mjs';
import {gestures} from './mac.mjs';

test('only the signed review claim can issue, once', () => {
  const {publicKey,privateKey} = generateKeyPairSync('ed25519');
  const env = {HUSH_REVIEW_PCM:'samples', HUSH_PEER:'100.64.0.2', HUSH_BIND:'100.64.0.1', HUSH_DNS:'localhost', HUSH_RELAY_PUBLIC:publicKey.export({format:'der',type:'spki'}).toString('base64')};
  let calls=0;
  const devices = {block:'test',issue:()=>{ calls++; return '012340'; }};
  assert.equal(reviewRelay(devices,{...env,HUSH_REVIEW_PCM:''}),null);
  const relay=reviewRelay(devices,env);
  const response={socket:{remoteAddress:env.HUSH_PEER,encrypted:true}};
  const {nonce}=relay({op:'review-challenge',block:'test'},response);
  const request={op:'review-claim',block:'test',signature:sign(null,Buffer.from(`hush-review-v1:test:${nonce}`),privateKey).toString('base64')};
  assert.ok(relay(request,{socket:{remoteAddress:'100.64.1.1',encrypted:true}}).error);
  assert.ok(relay({...request,signature:'x'.repeat(88)},response).error);
  assert.equal(calls,0);
  assert.equal(relay(request,response).code,'012340');
  assert.ok(relay(request,response).error);
  assert.ok(reviewRelay(devices,env)(request,response).error);
  assert.equal(calls,1);
});
test('six picker taps preserve zeros and malformed input stops',()=>{
  assert.deepEqual(gestures('021090').split('input tap').slice(0,6).map(s=>s.match(/input swipe/g)?.length??0),[0,2,1,0,9,0]);
  assert.throws(()=>gestures('12;345'));
});
