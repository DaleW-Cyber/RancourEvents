import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSnapshotCache,snapshotStore,createWomGate} from '../snapshot-cache.js';
const flush=()=>new Promise(r=>setImmediate(r));
test('cold snapshot returns immediately; requests coalesce; stale remains usable',async()=>{
 let now=1000,calls=0,complete,fail=false;
 const cache=createSnapshotCache({test:{interval:300000,load:()=>{calls++;return new Promise((resolve,reject)=>{complete=()=>fail?reject(Error('offline')):resolve([calls])})}}},{now:()=>now,log:()=>{}});
 assert.equal(cache.read('test').warming,true);assert.equal(cache.read('test').refreshing,true);
 const first=cache.refresh('test');assert.equal(first,cache.refresh('test'));await flush();assert.equal(calls,1);complete();
 const ready=await first;assert.deepEqual(ready.data,[1]);assert.equal(ready.refreshing,false);assert.equal(ready.stale,false);
 now+=300000;assert.deepEqual(cache.read('test').data,[1]);const next=cache.refresh('test');await flush();complete();
 assert.deepEqual((await next).data,[2]);now+=300000;fail=true;const stale=cache.read('test');assert.deepEqual(stale.data,[2]);assert.equal(stale.stale,true);
 const failed=cache.refresh('test');await flush();complete();const result=await failed;assert.deepEqual(result.data,[2]);assert.equal(result.stale,true);assert.notEqual(result.updatedAt,ready.updatedAt);
});
test('background jobs refresh without visits and honour independent intervals',async()=>{
 let now=1000;const timers=new Set(),calls={fast:0,slow:0};
 const cache=createSnapshotCache({fast:{interval:120000,load:async()=>++calls.fast},slow:{interval:300000,load:async()=>++calls.slow}},{now:()=>now,setTimer:(fn,ms)=>{const t={fn,at:now+ms};timers.add(t);return t},clearTimer:t=>timers.delete(t)});
 async function advance(ms){now+=ms;for(const t of [...timers])if(t.at<=now){timers.delete(t);t.fn()}await flush()}
 cache.start();await flush();await advance(5);assert.deepEqual(calls,{fast:1,slow:1});
 await advance(120000);assert.deepEqual(calls,{fast:2,slow:1});
 await advance(180000);assert.deepEqual(calls,{fast:3,slow:2});cache.stop();assert.equal(timers.size,0);
});
test('atomic snapshot survives cache recreation without repeat fetch',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'rancour-test-'));
 try{
 const store=snapshotStore('test',dir);let calls=0;
 const jobs={test:{interval:300000,load:async()=>[ ++calls ]}};
 const first=createSnapshotCache(jobs,{store,now:()=>1000});await first.refresh('test');
 const second=createSnapshotCache(jobs,{store,now:()=>2000});const restored=await second.refresh('test');
 assert.deepEqual(restored.data,[1]);assert.equal(calls,1);assert.equal(restored.updatedAt,new Date(1000).toISOString());
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('WOM gate spaces concurrent permits and honours shared cooldown',async()=>{
 let now=1000;const gate=createWomGate({now:()=>now,wait:async ms=>{now+=ms}});
 await Promise.all([gate.acquire(),gate.acquire(),gate.acquire()]);assert.equal(now,8000);
 gate.backoff(120000);await assert.rejects(gate.acquire(),{retryAfter:120000});now+=120000;await gate.acquire();
});
