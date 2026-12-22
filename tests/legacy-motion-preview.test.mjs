import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
Object.assign(process.env, {
 NODE_ENV:'test',DATABASE_URL:'postgresql://localhost/test',
 JWT_SECRET:'test-only-session-value',GOOGLE_CLIENT_ID:'test',
 RAZORPAY_KEY_ID:'test',RAZORPAY_KEY_SECRET:'test',RAZORPAY_WEBHOOK_SECRET:'test',
 R2_ACCOUNT_ID:'test',R2_ACCESS_KEY_ID:'test',R2_SECRET_ACCESS_KEY:'test',
 R2_BUCKET_NAME:'test',R2_PRIVATE_BUCKET_NAME:'test-private',R2_PUBLIC_URL:'https://example.invalid',
});
const {findLegacyMotion,addLegacyMotion,readLegacyMotion,sendLegacyMotion}=await import('../src/utils/legacyMotionPreview.ts');
const {r2}=await import('../src/config/r2.ts');
test('unapproved source identity, premium and unpublished items never access R2',async()=>{
 const original=r2.send;
 r2.send=async()=>{throw Error('R2 must not be accessed')};
 try {
  const row={id:'de010433-9a46-4efc-8ae7-7f91dbbae122',videoPath:'synthetic-source',mediaType:'VIDEO',active:true,status:'READY',deletedAt:null,isPremium:false};
  const dto={mediaType:'VIDEO',videoUrl:null,downloadUrl:null,premiumLocked:false,videoPreviewUrl:'poster.webp'};
  for(const mod of [{},{isPremium:true},{active:false},{deletedAt:new Date()},{mediaType:'IMAGE'},{status:'PROCESSING'},{id:'../../original'}]){
   const w={...row,...mod};assert.equal(findLegacyMotion(w),undefined);assert.equal(await addLegacyMotion(w,dto),dto);assert.equal(await readLegacyMotion(w),undefined);
  }
 } finally {r2.send=original}
});
test('Express returns exact full and single-range bytes and rejects malformed ranges',async()=>{
 const b=Buffer.from('synthetic preview bytes only');
 const app=express();app.get('/preview.mp4',(req,res)=>sendLegacyMotion(res,b,req.get('range')));
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 try {
  const u='http://127.0.0.1:'+server.address().port+'/preview.mp4';
  for(const [r,status,expect] of [[undefined,200,b],['bytes=0-8',206,b.subarray(0,9)],['bytes=-5',206,b.subarray(-5)],['bytes=7-',206,b.subarray(7)],['bytes=999-',416,Buffer.alloc(0)],['bytes=1-2,4-5',416,Buffer.alloc(0)]]){
   const resp=await fetch(u,r?{headers:{Range:r}}:{});assert.equal(resp.status,status);assert.equal(resp.headers.get('cache-control'),'private, no-store');assert.deepEqual(Buffer.from(await resp.arrayBuffer()),expect);
  }
 } finally {await new Promise(resolve=>server.close(resolve))}
});
