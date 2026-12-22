import test from 'node:test';
import assert from 'node:assert/strict';
import {routeFromHash,createRouteTransitions} from '../public/hub/transitions.js';
const route=routeFromHash;
function setup({native=false,enabled=true,throwNative=false}={}){
 const doc={documentElement:{dataset:{}},hidden:false};
 const commits=[],animations=[],snapshots=[];
 const target=(r,scope)=>({animate:(frames,options)=>{
   const a={r,scope,frames,options,cancelled:false,cancel(){this.cancelled=true}};
   animations.push(a);return a;
 }});
 if(throwNative)doc.startViewTransition=()=>{throw Error('unsupported')};
 else if(native)doc.startViewTransition=apply=>{
   let settle,done,rejectReady;
   const snapshot={skipped:false,apply,skipTransition(){this.skipped=true;rejectReady(Error('skipped'))},
    ready:new Promise((_resolve,reject)=>{rejectReady=reject}),
    updateCallbackDone:new Promise(resolve=>{done=resolve}),
    finished:new Promise(resolve=>{settle=resolve}),
    complete(){apply();done();settle()}};
   snapshots.push(snapshot);return snapshot;
 };
 const router=createRouteTransitions({document:doc,enabled:()=>enabled,target,commit:(r,previous)=>commits.push([r.key,previous?.key])});
 return {doc,commits,animations,snapshots,router,disable:()=>{enabled=false}};
}
test('route identity preserves meaningful bingo subroutes without guessing unknown destinations',()=>{
 assert.deepEqual(route('#pvm'),{page:'pvm',key:'pvm'});
 assert.deepEqual(route('#bingo/board/team-3'),{page:'bingo',key:'bingo/board/team-3'});
 assert.equal(route('#bingo/pets').key,'bingo/pets');
 assert.equal(route('#bingo/builder').key,'bingo/builder');
 assert.equal(route('#bingo/missing').key,'bingo');
 assert.equal(route('#https://evil.example').key,'home');
});
test('initial render is immediate; fallback animates only navigation and cancels superseded animation',()=>{
 const a=setup();a.router.go(route('#home'));assert.deepEqual(a.commits,[['home',undefined]]);assert.equal(a.animations.length,0);
 a.router.go(route('#members'));assert.equal(a.commits.at(-1)[0],'members');assert.equal(a.animations[0].scope,'page');
 a.router.go(route('#members'));assert.equal(a.animations.length,1);
 a.router.go(route('#bingo'));assert.equal(a.animations[0].cancelled,true);
 a.router.go(route('#bingo/board/team-2'));assert.equal(a.animations.at(-1).scope,'bingo');
});
test('native animation scopes page vs Bingo content and releases its styling',async()=>{
 const a=setup({native:true});a.router.go(route('#home'));a.router.go(route('#bingo'));
 assert.equal(a.doc.documentElement.dataset.routeTransition,'page');assert.equal(a.commits.length,1);
 a.snapshots[0].complete();await Promise.resolve();assert.equal(a.commits.at(-1)[0],'bingo');assert.equal(a.doc.documentElement.dataset.routeTransition,undefined);
 a.router.go(route('#bingo/stats'));assert.equal(a.doc.documentElement.dataset.routeTransition,'bingo');
 a.snapshots[1].complete();await Promise.resolve();assert.equal(a.commits.at(-1)[0],'bingo/stats');
});
test('rapid native clicks cannot commit an obsolete page or clear the newest transition',async()=>{
 const a=setup({native:true});a.router.go(route('#home'));a.router.go(route('#members'));a.router.go(route('#events'));
 assert.equal(a.snapshots[0].skipped,true);
 a.snapshots[0].complete();await Promise.resolve();
 assert.deepEqual(a.commits,[['home',undefined]]);assert.equal(a.doc.documentElement.dataset.routeTransition,'page');
 a.snapshots[1].complete();await Promise.resolve();assert.deepEqual(a.commits,[['home',undefined],['events','home']]);
});
test('returning to the last committed route cancels a pending navigation',async()=>{
 const a=setup({native:true});a.router.go(route('#home'));a.router.go(route('#members'));a.router.go(route('#home'));
 a.snapshots[0].complete();await Promise.resolve();
 assert.deepEqual(a.commits,[['home',undefined]]);assert.equal(a.doc.documentElement.dataset.routeTransition,undefined);
});
test('reduced motion, manual pause and hidden documents always navigate normally',()=>{
 const a=setup({native:true,enabled:false});a.router.go(route('#home'));a.router.go(route('#pvm'));
 assert.equal(a.commits.at(-1)[0],'pvm');assert.equal(a.snapshots.length,0);
 const b=setup({native:true});b.router.go(route('#home'));b.doc.hidden=true;b.router.go(route('#bingo'));
 assert.equal(b.commits.at(-1)[0],'bingo');assert.equal(b.snapshots.length,0);
 const c=setup();c.router.go(route('#home'));c.router.go(route('#events'));c.disable();c.router.cancelMotion();assert.ok(c.animations[0].cancelled);
 c.router.go(route('#bingo'));assert.equal(c.animations.length,1);assert.equal(c.commits.at(-1)[0],'bingo');
});
test('native API failure falls back to a short entrance without stranding navigation',()=>{
 const a=setup({throwNative:true});a.router.go(route('#home'));a.router.go(route('#pvm'));
 assert.equal(a.commits.at(-1)[0],'pvm');assert.equal(a.animations.length,1);assert.equal(a.doc.documentElement.dataset.routeTransition,undefined);
});
