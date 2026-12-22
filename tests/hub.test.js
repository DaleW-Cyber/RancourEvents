import test from 'node:test';
import assert from 'node:assert/strict';
import {createHubData,normaliseMembers,normaliseLeaderboard,normaliseEvents,normaliseBulkLeaderboard,selectLeaderboard,registerHubRoutes} from '../hub.js';
const fakePlayer={id:1,username:'test',displayName:'Test',ehb:42,exp:123,country:'GB',discordId:'private'};
test('member projection excludes unrelated private fields',()=>{
 const members=normaliseMembers({memberships:[{role:'owner',player:fakePlayer}]});
 assert.equal(members[0].name,'Test');assert.equal(members[0].ehb,42);assert.ok(!('country' in members[0]));assert.ok(!('discordId' in members[0]));
});
test('gains and hiscores are distinguished, negative/unranked values excluded',()=>{
 assert.deepEqual(normaliseLeaderboard([{player:fakePlayer,data:{gained:5}},{player:fakePlayer,data:{gained:-1}}],'week').map(r=>r.value),[5]);
 assert.deepEqual(normaliseLeaderboard([{player:fakePlayer,data:{kills:123}}],'all').map(r=>r.value),[123]);
});
test('only public future events are returned; sensitive fields removed',()=>{
 const future=new Date(Date.now()+86400000).toISOString();
 const rows=normaliseEvents(['public','member','staff','restricted'].map(visibility=>({visibility,name:visibility,startTime:future,sourceChannelId:'private',requiredRoleIds:['secret']})));
 assert.equal(rows.length,1);assert.equal(rows[0].name,'public');assert.ok(!('sourceChannelId'in rows[0]));
});
test('hub reads never wait for upstream; stale data is retained',async()=>{
 let now=0,calls=0,fail=false;
 const d=createHubData({now:()=>now,ttl:100,gate:{acquire:async()=>{},backoff(){}},log:()=>{},fetcher:async()=>{calls++;return {ok:!fail,status:503,json:async()=>({memberships:[{role:'member',player:fakePlayer}]})}}});
 assert.equal(d.members().warming,true);
 const a=d.refresh('members'),b=d.refresh('members');assert.equal(a,b);
 assert.equal((await a).data.length,1);assert.equal(calls,1);
 now=1001;fail=true;const stale=d.members();assert.equal(stale.stale,true);assert.equal(stale.data.length,1);
 assert.equal((await d.refresh('members')).stale,true);assert.equal(calls,2);
 assert.deepEqual(d.members().data,stale.data);
 assert.throws(()=>d.leaderboard('unknown','week'));assert.throws(()=>d.leaderboard('ehb','unknown'));
});
test('bulk rankings select each metric locally, excluding unranked values',()=>{
 const players=[fakePlayer,{...fakePlayer,id:2,displayName:'Second'}];
 const gains=normaliseBulkLeaderboard(players.map((player,i)=>({player,data:[{metric:'ehb',gained:i+3},{metric:'nex',gained:i?1:8},{metric:'overall',gained:-1}]})),'week');
 assert.deepEqual(selectLeaderboard(gains,'ehb').map(r=>r.value),[4,3]);
 assert.deepEqual(selectLeaderboard(gains,'nex').map(r=>r.value),[8,1]);
 assert.deepEqual(selectLeaderboard(gains,'overall'),[]);
 const hiscores=normaliseBulkLeaderboard([{player:fakePlayer,data:{data:{skills:{overall:{experience:10}},bosses:{nex:{kills:42}},computed:{ehb:{value:6}},activities:{collections_logged:{score:7}}}}}],'all');
 assert.equal(selectLeaderboard(hiscores,'overall')[0].value,10);
 assert.equal(selectLeaderboard(hiscores,'nex')[0].value,42);
 assert.equal(selectLeaderboard(hiscores,'ehb')[0].value,6);
 assert.equal(selectLeaderboard(hiscores,'collections_logged')[0].value,7);
});
test('all metric selections reuse one period snapshot',async()=>{
 const calls=[];
 const d=createHubData({gate:{acquire:async()=>{},backoff(){}},fetcher:async url=>{calls.push(url);return {ok:true,json:async()=>[{player:fakePlayer,data:[{metric:'ehb',gained:3},{metric:'nex',gained:42}]}]}}});
 assert.equal(d.leaderboard('ehb','week').warming,true);assert.equal(d.leaderboard('nex','week').warming,true);
 await d.refresh('lb-week');
 assert.deepEqual(calls,['https://api.wiseoldman.net/v2/groups/9180/bulk-gained?period=week']);
 assert.equal(d.leaderboard('nex','week').data[0].value,42);
 assert.equal(d.leaderboard('ehb','week').data[0].value,3);
});
test('registers isolated hub routes; invalid filter is rejected',()=>{
 const routes=new Map();registerHubRoutes({get:(path,handler)=>routes.set(path,handler)},{});assert.ok(routes.has('/hub'));assert.ok(!routes.has('/'));assert.ok(!routes.has('/bingo'));
 let code;routes.get('/api/hub/leaderboard')({query:{metric:'bad'}},{status(n){code=n;return this},json(){}});assert.equal(code,400);
});
