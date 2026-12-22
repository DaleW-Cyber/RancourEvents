import test from 'node:test';
import assert from 'node:assert/strict';
import {createHubData,normaliseMembers,normaliseLeaderboard,normaliseEvents,registerHubRoutes} from '../hub.js';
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
test('cache coalesces requests and falls back to labelled stale data',async()=>{
 let now=0,calls=0,fail=false;
 const d=createHubData({now:()=>now,ttl:100,fetcher:async()=>{calls++;return {ok:!fail,status:503,json:async()=>({memberships:[{role:'member',player:fakePlayer}]})}}});
 const [a,b]=await Promise.all([d.members(),d.members()]);assert.equal(calls,1);assert.deepEqual(a,b);
 now=101;fail=true;const stale=await d.members();assert.equal(stale.stale,true);assert.equal(stale.data.length,1);
 await d.members();assert.equal(calls,2);
 assert.throws(()=>d.leaderboard('unknown','week'));assert.throws(()=>d.leaderboard('ehb','unknown'));
});
test('registers isolated hub routes; invalid filter is rejected',()=>{
 const routes=new Map();registerHubRoutes({get:(path,handler)=>routes.set(path,handler)},{});assert.ok(routes.has('/hub'));assert.ok(!routes.has('/'));assert.ok(!routes.has('/bingo'));
 let code;routes.get('/api/hub/leaderboard')({query:{metric:'bad'}},{status(n){code=n;return this},json(){}});assert.equal(code,400);
});
