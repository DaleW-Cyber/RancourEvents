import test from 'node:test';
import assert from 'node:assert/strict';
import {createSnapshotClient} from '../public/hub/snapshot-client.js';
test('browser coalesces cold requests, polls once ready, preserves cached data on failure',async()=>{
 let now=0,calls=0,fail=false;
 const payload={data:[1],updatedAt:'2026-12-22T12:00:00Z'};
 const client=createSnapshotClient({now:()=>now,wait:async ms=>{now+=ms},fetcher:async()=>{calls++;return calls===1?{status:202,json:async()=>({warming:true,retryAfter:2})}:fail?{ok:false,status:503,json:async()=>({error:'offline'})}:{ok:true,status:200,json:async()=>payload}}});
 const a=client.read('members'),b=client.read('members');assert.equal(a,b);
 assert.deepEqual(await a,payload);assert.equal(calls,2);
 assert.equal(client.peek('members'),payload);assert.equal(await client.read('members'),payload);assert.equal(calls,2);
 fail=true;await assert.rejects(client.read('members',{force:true}));assert.equal(client.peek('members'),payload);
});
