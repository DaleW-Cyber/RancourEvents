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
 assert.equal(read('event').warming,true);
 const a=read.refresh('event'),b=read.refresh('event');assert.equal(a,b);
 assert.equal((await a).data.teams.length,1);assert.equal(calls,1);
 read('event');assert.equal(calls,1);time=301_000;assert.equal(read('event').stale,true);await read.refresh('event');assert.equal(calls,2);
 assert.throws(()=>read('../private'));
});
test('normal instance reads existing loader and retains last good bingo snapshot',async()=>{
 let time=0,fail=false;
 const read=createBingoReader({now:()=>time,log:()=>{},loaders:{event:async()=>{if(fail)throw Error('offline');return event;}}});
 assert.equal((await read.refresh('event')).stale,false);fail=true;time=301_000;
 assert.equal(read('event').stale,true);await read.refresh('event');time=901_000;
 assert.equal(read('event').data.teams.length,1);
});
test('route is read-only and unknown views are rejected',async()=>{
 let handler;
 const app={get(path,fn){assert.equal(path,'/api/hub/bingo/:kind');handler=fn}};
 registerBingoHubRoutes(app,{store:null,loaders:{event:async()=>event}});
 const response={code:200,body:null,status(n){this.code=n;return this},set(){return this},json(v){this.body=v;return this}};
 await handler({params:{kind:'event'}},response);assert.equal(response.code,202);assert.equal(response.body.warming,true);
 await new Promise(r=>setImmediate(r));response.code=200;await handler({params:{kind:'event'}},response);assert.equal(response.body.data.teams.length,1);
 await handler({params:{kind:'unknown'}},response);assert.equal(response.code,404);
});

import {parseBingoStats,statsNeedRepair,repairPartialStats} from '../bingo-stats.js';
test('rank-block parser handles Google CSV header offsets and preserves top spots',()=>{
 const starts=[0,5,9,13,17], rows=[];
 const row=(r,individual=false)=>{const line=Array(20).fill('');for(const i of starts.slice(0,individual?4:5)){line[i]=String(r);line[i+1]='test '+r;line[i+2]='10';if(i===0)line[i+3]='50%'}return line};
 rows.push(['title'],['Place','Team','Tiles'],...Array.from({length:3},(_,i)=>row(i+1)),['','Grand Total','30'],[],['Individual'],['Place','Member','Points'],...Array.from({length:10},(_,i)=>row(i+1,true)),['','Top 10 Total','100']);
 for(const offset of [0,1,2]){
   const p=parseBingoStats(rows.slice(offset),refreshedAt);
   assert.equal(p.teamPanels[0].rows[0][0],'1');assert.equal(p.individualPanels[0].rows.length,10);
   assert.equal(p.individualPanels[0].rows[0][1],'test 1');assert.equal(p.individualPanels[3].title,'GP Made (Verified Drops) - Individual');
 }
});
test('partial source never uses numeric rows as headings or invents missing placements',()=>{
 const raw={teamPanels:[{headers:['1','Team A','10','30%'],rows:[['2','Team B','9','25%'],['','Grand Total','19','']],total:['','Member','','']}],individualPanels:[{title:'2',headers:['3','Player','2.1'],rows:[['4','Player 2','1.5']]}]};
 assert.ok(statsNeedRepair(raw));const p=repairPartialStats(raw);
 assert.equal(p.teamPanels[0].rows[0][0],'1');
 assert.equal(p.teamPanels[0].total[1],'Grand Total');
 assert.equal(p.individualPanels[0].rows[0][0],'3');
 assert.match(p.individualPanels[0].note,/omitted/);
});
