import test from 'node:test';
import assert from 'node:assert/strict';
import {newDraft,newRule,normaliseDraft,resizeDraft,clippedTiles,swapTiles,copyDraft,duplicateTile,readiness,evaluateTile,scoreBoard,draftFromArchive} from '../public/hub/event-model.js';
const ready=(t,title,rule,points=1)=>Object.assign(t,{title,points,rules:[rule]});
const rule=(type,target,quantity=1,items=[])=>({type,target,quantity,items});
const evidence=(d,t,type,target,amount=1,extra={})=>({id:Math.random().toString(36).slice(2),eventId:d.id,teamId:'test',tileId:t.id,type,target,amount,verified:true,...extra});
test('new drafts support arbitrary rectangular layouts; resizing preserves coordinates and IDs',()=>{
 const d=newDraft({rows:4,cols:6});assert.equal(d.tiles.length,24);
 ready(d.tiles[7],'Nex',rule('drop','Nihil horn'));const original=d.tiles[7].id;
 const expanded=resizeDraft(d,5,8);assert.equal(expanded.tiles[9].id,original);assert.equal(expanded.tiles.length,40);
 assert.equal(clippedTiles(expanded,2,2).length,0);assert.equal(clippedTiles(expanded,2,1).length,1);
 const moved=swapTiles(expanded,9,0);assert.equal(moved.tiles[0].id,original);assert.equal(d.tiles[7].id,original);
 assert.throws(()=>resizeDraft(d,11,2));assert.throws(()=>swapTiles(d,0,99));
});
test('portable draft imports reject unsupported layouts, malformed rules and duplicate identities',()=>{
 const d=newDraft({rows:3,cols:5});assert.deepEqual(normaliseDraft(JSON.parse(JSON.stringify(d))),d);
 assert.throws(()=>normaliseDraft({...d,version:2}));assert.throws(()=>normaliseDraft({...d,rows:10}));assert.throws(()=>normaliseDraft({...d,tiles:[]}));
 const broken=structuredClone(d);broken.tiles[0].rules=[{type:'execute arbitrary code'}];assert.throws(()=>normaliseDraft(broken));
 broken.tiles[0]=broken.tiles[1];assert.throws(()=>normaliseDraft(broken));
 const copy=copyDraft(d);assert.notEqual(copy.id,d.id);assert.notEqual(copy.tiles[0].id,d.tiles[0].id);assert.notEqual(duplicateTile(d.tiles[0]).id,d.tiles[0].id);
});
test('event validation checks dates, team limits and all rules without trusting imported scores',()=>{
 const d=newDraft({rows:2,cols:2});assert.ok(readiness(d).length>0);
 d.start='2027-01-01';d.end='2027-01-02';d.minTeam=3;d.maxTeam=2;
 for(const t of d.tiles)ready(t,'Tile',rule('manual','staff review'));
 assert.match(readiness(d)[0],/Maximum team size/);d.maxTeam=3;assert.deepEqual(readiness(d),[]);
 const imported=normaliseDraft({...d,status:'active',score:999,tiles:d.tiles.map(t=>({...t,complete:true}))});
 assert.equal(imported.status,undefined);assert.equal(imported.score,undefined);assert.equal(imported.tiles[0].complete,undefined);
});
test('AND/OR rules and unique sets evaluate verified scoped evidence only, deduplicated',()=>{
 const d=newDraft({rows:2,cols:2}),t=d.tiles[0];
 ready(t,'Raids',rule('drop','Twisted bow',2));t.rules.push(rule('kc','Chambers of Xeric',10));
 const drop=evidence(d,t,'drop','Twisted bow',1),kc=evidence(d,t,'kc','Chambers of Xeric',10);
 const scope={eventId:d.id,teamId:'test'};
 const entries=[drop,drop,kc,evidence(d,t,'drop','Twisted bow',100,{verified:false}),evidence(d,t,'drop','Twisted bow',100,{teamId:'other'}),evidence(d,t,'drop','Twisted bow',100,{tileId:d.tiles[1].id}),evidence(d,t,'drop','Twisted bow',100,{eventId:'other'})];
 const a=evaluateTile(t,entries,scope);assert.equal(a.complete,false);assert.equal(a.progress,.75);
 t.mode='any';assert.equal(evaluateTile(t,entries,scope).complete,true);
 t.mode='all';entries.push(evidence(d,t,'drop','TWISTED BOW'));assert.equal(evaluateTile(t,entries,scope).complete,true);
 t.rules=[rule('set','',1,['Twisted bow','Dexterous prayer scroll'])];assert.equal(evaluateTile(t,entries,scope).progress,.5);
 entries.push(evidence(d,t,'drop','Dexterous prayer scroll'));assert.equal(evaluateTile(t,entries,scope).complete,true);
});
test('scoring supports weighted tiles and rectangular lines with square-only diagonals',()=>{
 const d=newDraft({rows:2,cols:3});d.lineBonus=5;
 for(const t of d.tiles)ready(t,'Boss',rule('category','Nex',2),3);
 const entries=d.tiles.map(t=>evidence(d,t,'drop','Nihil horn',2,{content:'Nex'}));
 const s=scoreBoard(d,entries,'test');assert.equal(s.complete,6);assert.equal(s.lines,5);assert.equal(s.score,43);
 d.scoring='tiles';assert.equal(scoreBoard(d,entries,'test').score,31);
 assert.equal(scoreBoard(d,entries,'other').score,0);
});
test('legacy archive becomes an unconfigured draft, never imports old scores or rosters',()=>{
 const d=draftFromArchive({title:'Legacy',teams:[{roster:[{name:'Private'}],drops:[{}],tiles:Array.from({length:36},(_,i)=>({id:i+1,title:'Boss '+i,content:'Nex',difficulty:'H',progress:100,rule:'Any unique'}))}]});
 assert.equal(d.rows,6);assert.equal(d.cols,6);assert.equal(d.tiles[0].title,'Boss 0');assert.equal(d.tiles[0].notes,'Any unique');assert.equal(d.tiles[0].rules[0].target,'');
 assert.equal(scoreBoard(d,[],'test').complete,0);assert.ok(!JSON.stringify(d).includes('Private'));
});
