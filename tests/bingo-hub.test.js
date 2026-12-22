import test from 'node:test';
import assert from 'node:assert/strict';
import {projectBingo,createBingoReader,registerBingoHubRoutes} from '../bingo-hub.js';
const refreshedAt='2026-12-22T12:00:00.000Z';
const event={refreshedAt,workbookTitle:'Example test workbook',sheetUrl:'private',teams:[{id:'team-1',score:21.5,roster:[{name:'test player',discordId:'private',timezone:'private',dropPoints:'12',ehbGained:'2'}],tiles:[{id:1,progress:100,requirements:{columns:['Item','Needed','Earned'],rows:[{item:'test item',value1:'1',value2:'1'}]}}],drops:Array.from({length:15},(_,i)=>({dropNumber:i+1,drop:'test item',member:'test player',tileId:1}))}],bounties:[]};
test('event projection preserves tile data and full drop history, strips private fields',()=>{
 const result=projectBingo('event',event);
 assert.equal(result.teams[0].roster[0].name,'test player');
 assert.equal(result.teams[0].tiles[0].requirements.rows[0].value2,'1');
 assert.equal(result.teams[0].drops.length,15);
 assert.ok(!JSON.stringify(result).includes('private'));
});
test('rejects invalid upstream payloads, accepts empty valid datasets',()=>{
 assert.throws(()=>projectBingo('event',{refreshedAt,teams:[]}));
 assert.deepEqual(projectBingo('items',{refreshedAt,items:[],pets:[]}),{refreshedAt,items:[],pets:[]});
 assert.throws(()=>projectBingo('anything',{refreshedAt}));
});
test('preview uses only fixed public source; requests coalesce and cache',async()=>{
 let calls=0,time=0;
 const read=createBingoReader({preview:true,now:()=>time,fetchImpl:async(url,opts)=>{
  calls++;assert.equal(url,'https://bingo.rancourpvm.com/api/event');assert.equal(opts.redirect,'error');return {ok:true,json:async()=>event}
 }});
 const [a,b]=await Promise.all([read('event'),read('event')]);assert.equal(calls,1);assert.deepEqual(a,b);
 await read('event');assert.equal(calls,1);time=61_000;await read('event');assert.equal(calls,2);
 await assert.rejects(read('../private'));
});
test('normal instance reads existing loader; stale fallback expires',async()=>{
 let time=0,fail=false;
 const read=createBingoReader({now:()=>time,loaders:{event:async()=>{if(fail)throw Error('offline');return event;}}});
 assert.equal((await read('event')).stale,false);fail=true;time=61_000;
 assert.equal((await read('event')).stale,true);time=901_000;await assert.rejects(read('event'));
});
test('route is read-only and unknown views are rejected',async()=>{
 let handler;
 const app={get(path,fn){assert.equal(path,'/api/hub/bingo/:kind');handler=fn}};
 registerBingoHubRoutes(app,{loaders:{event:async()=>event}});
 const response={code:200,body:null,status(n){this.code=n;return this},set(){return this},json(v){this.body=v;return this}};
 await handler({params:{kind:'event'}},response);assert.equal(response.body.data.teams.length,1);
 await handler({params:{kind:'unknown'}},response);assert.equal(response.code,404);
});
