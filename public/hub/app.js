import { showBingo, refreshBingo, prefetchBingo } from './bingo.js';
import { createRouteTransitions, routeFromHash } from './transitions.js';
import { snapshotClient } from './snapshot-client.js';
const $=id=>document.getElementById(id);
const metrics={ehb:'Efficient bossing hours',overall:'Overall XP',ehp:'Efficient hours played',chambers_of_xeric:'Chambers of Xeric',chambers_of_xeric_challenge_mode:'Chambers of Xeric (CM)',theatre_of_blood:'Theatre of Blood',theatre_of_blood_hard_mode:'Theatre of Blood (HM)',tombs_of_amascut:'Tombs of Amascut',tombs_of_amascut_expert:'Tombs of Amascut (Expert)',nex:'Nex',nightmare:'Nightmare',phosanis_nightmare:'Phosani’s Nightmare',yama:'Yama',doom_of_mokhaiotl:'Doom of Mokhaiotl',collections_logged:'Collections logged',vardorvis:'Vardorvis',duke_sucellus:'Duke Sucellus',the_leviathan:'The Leviathan',the_whisperer:'The Whisperer',araxxor:'Araxxor',sol_heredit:'Sol Heredit',the_corrupted_gauntlet:'Corrupted Gauntlet',general_graardor:'General Graardor',kreearra:'Kree’arra',kril_tsutsaroth:'K’ril Tsutsaroth',commander_zilyana:'Commander Zilyana',vorkath:'Vorkath',zulrah:'Zulrah',phantom_muspah:'Phantom Muspah',corporeal_beast:'Corporeal Beast'};
const titles={home:'Overview',members:'Members',pvm:'PvM rankings',events:'Events',bingo:'Bingo'};
const state={members:[],achievements:[],events:[],competitions:[],page:0,period:'week',metric:'ehb',loaded:new Map(),errors:new Map(),lbRequest:0, rankPage:0, rankRows:[]};
const fmt=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString('en-GB',{maximumFractionDigits:2}):'—';
const compact=n=>typeof n==='number'&&Number.isFinite(n)?Intl.NumberFormat('en-GB',{notation:'compact',maximumFractionDigits:2}).format(n):'—';
const nice=s=>String(s||'').replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const date=s=>s&&Number.isFinite(Date.parse(s))?new Date(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'—';
const relative=s=>{const t=Date.parse(s);if(!Number.isFinite(t))return '—';const d=Math.max(0,Math.floor((Date.now()-t)/86400000));return d===0?'Today':d===1?'Yesterday':d+'d ago'};
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const add=(parent,...children)=>{parent.append(...children);return parent};
const empty=(parent,text)=>parent.replaceChildren(node('p',text,'empty'));
const link=(text,href,cls)=>{const a=node('a',text,cls);a.href=href;return a};
const cell=(row,content)=>{const t=node('td');t.append(content instanceof Node?content:document.createTextNode(String(content)));row.append(t);return t};
function profile(p){
  const m=state.members.find(r=>r.id===p.id)||p;
  $('profile-name').textContent=m.name;
  const list=node('div',undefined,'profile-metrics');
  for(const [label,val] of [['Total XP',compact(m.exp)],['EHB',fmt(m.ehb)],['EHP',fmt(m.ehp)]]){
    list.append(add(node('div'),node('span',label),node('strong',val)));
  }
  const meta=node('p',undefined,'profile-meta');
  meta.append(document.createTextNode([m.role?nice(m.role):null,m.type?nice(m.type):null,m.joined?'Joined '+date(m.joined):null,m.lastChangedAt?'Last progressed '+date(m.lastChangedAt):null].filter(Boolean).join(' · ')));
  const a=link('View full Wise Old Man profile ↗','https://wiseoldman.net/players/'+encodeURIComponent(m.username||m.name),'button');a.target='_blank';a.rel='noopener';
  $('profile-body').replaceChildren(meta,list,a);$('profile').showModal();
}
function playerButton(p){const b=node('button',p.name||'Unknown','player-link');b.type='button';b.addEventListener('click',()=>profile(p));return b}
$('close-profile').onclick=()=>$('profile').close();
$('profile').addEventListener('click',e=>{if(e.target===$('profile'))$('profile').close()});
async function query(path,force=false){
  const payload=await snapshotClient.read(path,{force});
  if(!Array.isArray(payload.data))throw Error('Unexpected data');
  return payload;
}
function status(id,payload,error){
  const el=$(id);if(!el)return;
  const stamp=payload?.updatedAt?new Date(payload.updatedAt).toLocaleString('en-GB'):'';
  el.textContent=stamp?(error||payload.stale?'Last available snapshot · ':payload.refreshing?'Refreshing · snapshot ':'Updated ')+stamp:error?'Source temporarily unavailable. Try again shortly.':'';
}
async function source(key,render,statusIds){
  // Public events may change visibility. Do not keep an expired event snapshot
  // on screen when its source cannot be reached.
  if(key==='events'&&state.snapshots?.events&&Date.now()-Date.parse(state.snapshots.events.updatedAt)>=30*60_000){
    state.events=[];state.loaded.delete(key);delete state.snapshots.events;state.errors.set(key,true);statusIds.forEach(id=>status(id,null,true));render();
  }
  if(state.loaded.has(key)&&Date.now()-state.loaded.get(key)<30_000){return}
  if(state.loading?.has(key))return;(state.loading||=new Set()).add(key);
  try{
    const p=await query(key),previous=state.snapshots?.[key];
    if(key==='events'&&Date.now()-Date.parse(p.updatedAt)>=30*60_000)throw Error('Expired event snapshot');
    state[key]=p.data;state.loaded.set(key,Date.now());state.errors.delete(key);
    (state.snapshots||={})[key]=p;
    statusIds.forEach(id=>status(id,p));
    if(!previous||previous.updatedAt!==p.updatedAt)render();
  }catch(e){state.errors.set(key,true);statusIds.forEach(id=>status(id,state.snapshots?.[key],true));if(!state.loaded.has(key))render()}
  finally{state.loading.delete(key)}
}
function renderMembers(){
  const data=state.members,err=state.errors.has('members');
  $('count').textContent=err&&!data.length?'—':fmt(data.length);
  for(const [key,id] of [['exp','xp'],['ehb','ehb'],['ehp','ehp']]){
    const eligible=data.filter(m=>typeof m[key]==='number');
    $(id).textContent=eligible.length?compact(eligible.reduce((total,m)=>total+m[key],0)):'—';
  }
  const rank=$('member-rank'),selected=rank.value;
  rank.replaceChildren(new Option('All ranks',''),...[...new Set(data.map(m=>m.role).filter(Boolean))].sort().map(v=>new Option(nice(v),v)));
  rank.value=[...rank.options].some(o=>o.value===selected)?selected:'';
  renderRoster();
}
function renderRoster(){
  const q=$('member-search').value.toLowerCase().trim(),rank=$('member-rank').value,sort=$('member-sort').value;
  const rows=state.members.filter(m=>(!rank||m.role===rank)&&(!q||m.name.toLowerCase().includes(q)||m.username.toLowerCase().includes(q)));
  rows.sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):(b[sort]??-1)-(a[sort]??-1)||a.name.localeCompare(b.name));
  const per=25,pages=Math.max(1,Math.ceil(rows.length/per));state.page=Math.min(state.page,pages-1);
  const body=$('member-rows');body.replaceChildren();
  for(const m of rows.slice(state.page*per,(state.page+1)*per)){
    const tr=node('tr');cell(tr,playerButton(m));cell(tr,nice(m.role)||'—');cell(tr,fmt(m.exp));cell(tr,fmt(m.ehb));cell(tr,fmt(m.ehp));cell(tr,relative(m.lastChangedAt));body.append(tr);
  }
  if(!rows.length){const tr=node('tr'),td=cell(tr,state.errors.has('members')?'Roster unavailable':state.loaded.has('members')?'No matching accounts':'Loading roster…');td.colSpan=6;body.append(tr)}
  $('page-number').textContent=rows.length?fmt(state.page*per+1)+'–'+fmt(Math.min((state.page+1)*per,rows.length))+' of '+fmt(rows.length):'0 accounts';
  $('previous').disabled=state.page===0;$('next').disabled=state.page>=pages-1;
}
for(const id of ['member-search','member-rank','member-sort'])$(id).addEventListener(id==='member-search'?'input':'change',()=>{state.page=0;renderRoster()});
$('previous').onclick=()=>{state.page--;renderRoster()};$('next').onclick=()=>{state.page++;renderRoster()};
function renderActivity(){
  const box=$('activity'),filter=$('activity-filter').value;
  const rows=state.achievements.filter(a=>filter==='all'||(filter==='kills'&&a.measure==='kills')||(filter==='collections'&&a.metric==='collections_logged')).slice(0,15);
  box.replaceChildren();
  for(const a of rows){
    const icon=node('div',a.measure==='kills'?'⚔':a.metric==='collections_logged'?'✦':'◆','feed-icon');icon.setAttribute('aria-hidden','true');
    const info=node('div',undefined,'feed-main');info.append(playerButton(a.player),node('p',a.name));
    const time=node('time',relative(a.date));if(a.date)time.dateTime=a.date;
    box.append(add(node('div',undefined,'feed-row'),icon,info,time));
  }
  if(!rows.length)empty(box,state.errors.has('achievements')?'Activity temporarily unavailable.':state.loaded.has('achievements')?'No matching achievements.':'Loading clan achievements…');
}
$('activity-filter').onchange=renderActivity;
for(const [key,label] of Object.entries(metrics))$('metric').append(new Option(label,key));
const featured=[['ehb','PvM progression'],['chambers_of_xeric','Raids I'],['theatre_of_blood','Raids II'],['tombs_of_amascut','Raids III'],['nex','God Wars Dungeon'],['yama','Boss'],['doom_of_mokhaiotl','Boss'],['collections_logged','Collection log']];
for(const [key,desc] of featured){const b=node('button',metrics[key]);b.dataset.metric=key;b.append(node('small',desc));b.onclick=()=>{state.metric=key;$('metric').value=key;loadLeaderboard()};$('boss-shortcuts').append(b)}
$('metric').onchange=()=>{state.metric=$('metric').value;loadLeaderboard()};
$('periods').onclick=e=>{const button=e.target.closest('button[data-period]');if(!button)return;state.period=button.dataset.period;loadLeaderboard()};
function lbPath(metric,period){return 'leaderboard?'+new URLSearchParams({metric,period})}
function renderCompact(rows){const b=$('home-lb');b.replaceChildren();rows.slice(0,5).forEach((r,i)=>b.append(add(node('div',undefined,'rank-row'),node('span',i+1,'rank-num'),playerButton(r.player),node('strong',fmt(r.value)))));if(!rows.length)empty(b,'No tracked EHB gains.')}
async function homeLeaderboard(){
  const path=lbPath('ehb','week'),cached=snapshotClient.peek(path);
  if(cached&&state.homeRankingAt!==cached.updatedAt){renderCompact(cached.data);state.homeRankingAt=cached.updatedAt}
  if(cached)status('home-lb-status',cached);
  try{
    const p=await query(path);
    if(state.homeRankingAt!==p.updatedAt){renderCompact(p.data);state.homeRankingAt=p.updatedAt}
    status('home-lb-status',p);
  }catch{status('home-lb-status',cached,true);if(!cached)empty($('home-lb'),'Rankings temporarily unavailable.')}
}
function renderRankingPage(){
  const per=25,rows=state.rankRows,pages=Math.max(1,Math.ceil(rows.length/per));
  state.rankPage=Math.max(0,Math.min(state.rankPage,pages-1));
  const start=state.rankPage*per,table=$('ranking-rows');
  table.replaceChildren();
  rows.slice(start,start+per).forEach((r,i)=>{const tr=node('tr');cell(tr,start+i+1);cell(tr,playerButton(r.player));cell(tr,fmt(r.value));table.append(tr)});
  $('rank-page').textContent=rows.length?(start+1)+'–'+Math.min(start+per,rows.length)+' of '+rows.length:'0 results';
  $('rank-prev').disabled=!state.rankPage;$('rank-next').disabled=state.rankPage>=pages-1;
  if(!rows.length){const tr=node('tr');cell(tr,'No tracked results for these filters.').colSpan=3;table.append(tr)}
}
$('rank-prev').onclick=()=>{state.rankPage--;renderRankingPage()};
$('rank-next').onclick=()=>{state.rankPage++;renderRankingPage()};
async function loadLeaderboard(){
  const id=++state.lbRequest,metric=state.metric,period=state.period,path=lbPath(metric,period);
  const changed=state.rankPath!==path;state.rankPath=path;
  const metricLabel=metrics[metric],periodLabel={day:'Daily',week:'Weekly',month:'Monthly',year:'Yearly',all:'All-time'}[period];
  $('ranking-title').textContent=periodLabel+' '+metricLabel+(period==='all'?'':' gained');$('ranking-note').textContent=period==='all'?'Recorded hiscores · Wise Old Man':'Rolling period · Wise Old Man';
  $('value-heading').textContent=period==='all'?'Recorded total':'Gain';
  for(const b of $('periods').querySelectorAll('button')){const active=b.dataset.period===period;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))}
  for(const b of $('boss-shortcuts').querySelectorAll('button'))b.classList.toggle('active',b.dataset.metric===metric);
  const table=$('ranking-rows'),cached=snapshotClient.peek(path);
  if(changed){state.rankPage=0;state.rankSnapshotAt=null}
  if(cached){
    if(changed||state.rankSnapshotAt!==cached.updatedAt){state.rankRows=cached.data;state.rankSnapshotAt=cached.updatedAt;renderRankingPage()}
    status('ranking-status',cached);
  }else if(changed||!state.rankSnapshotAt){
    state.rankRows=[];$('rank-page').textContent='';$('rank-prev').disabled=true;$('rank-next').disabled=true;
    table.replaceChildren();const loading=node('tr');cell(loading,'Loading rankings…').colSpan=3;table.append(loading);
    status('ranking-status',null,false);
  }
  try{
    const payload=await query(path);if(id!==state.lbRequest)return;
    status('ranking-status',payload);
    if(state.rankSnapshotAt!==payload.updatedAt){state.rankRows=payload.data;state.rankSnapshotAt=payload.updatedAt;renderRankingPage()}
  }catch{
    if(id!==state.lbRequest)return;
    status('ranking-status',cached,true);
    if(!cached){table.replaceChildren();const tr=node('tr');cell(tr,'Rankings temporarily unavailable.').colSpan=3;table.append(tr)}
  }

}
function eventRow(event,competition=false){
  const dt=new Date(event.start),valid=Number.isFinite(dt.getTime());
  const tile=add(node('div',undefined,'date-tile'),node('strong',valid?dt.getDate():'—'),node('span',valid?dt.toLocaleString('en-GB',{month:'short'}):'TBC'));
  const info=node('div',undefined,'event-info');
  let title=competition?link(event.name,'https://wiseoldman.net/competitions/'+event.id):node('b',event.name);
  if(competition){title.target='_blank';title.rel='noopener';title.style.fontWeight='650'}
  const sub=[date(event.start)+(event.end?' – '+date(event.end):''),competition?(metrics[event.metric]||nice(event.metric)):null,competition&&event.participants!==null?fmt(event.participants)+' participants':!competition&&event.signups!==null?fmt(event.signups)+' signups':null].filter(Boolean).join(' · ');
  info.append(title,node('p',sub));
  const active=Date.parse(event.start)<=Date.now()&&Date.parse(event.end)>Date.now();
  const label=active?'Active':Date.parse(event.end)<Date.now()?'Ended':'Upcoming';
  return add(node('div',undefined,'event-row'),tile,info,node('span',label,'tag'+(active?' live':'')));
}
function renderEvents(){
  for(const [id,limit] of [['home-events',3],['events-list',40]]){
    const box=$(id);box.replaceChildren();state.events.slice(0,limit).forEach(e=>box.append(eventRow(e)));
    if(!state.events.length)empty(box,state.errors.has('events')?'Public event feed temporarily unavailable.':state.loaded.has('events')?'No public events currently scheduled.':'Loading events…')
  }
}
function renderCompetitions(){
  const home=$('home-competitions');home.replaceChildren();
  const current=state.competitions.filter(e=>Date.parse(e.end)>Date.now()).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)).slice(0,3);
  current.forEach(e=>home.append(eventRow(e,true)));
  if(!current.length)empty(home,state.errors.has('competitions')?'Competition feed unavailable.':state.loaded.has('competitions')?'No current competitions.':'Loading competitions…');
  const box=$('competitions'),filter=$('competition-filter').value;box.replaceChildren();
  const filtered=state.competitions.filter(e=>filter==='all'||(filter==='open'&&Date.parse(e.end)>Date.now())||(filter==='ended'&&Date.parse(e.end)<=Date.now()));
  filtered.forEach(e=>box.append(eventRow(e,true)));
  if(!filtered.length)empty(box,state.errors.has('competitions')?'Competitions temporarily unavailable.':state.loaded.has('competitions')?'No matching competitions.':'Loading competitions…')
}
$('competition-filter').onchange=renderCompetitions;
function renderRoute({page},previous){
  const priorFocus=document.activeElement;
  const oldPage=previous&&$(previous.page);
  const moveFocus=!!oldPage&&oldPage.contains(priorFocus);
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  for(const section of document.querySelectorAll('.page'))section.hidden=section.id!==page;
  for(const a of document.querySelectorAll('[data-tab]')){const active=a.dataset.tab===page;a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
  document.title=titles[page]+' | Rancour PvM';
  if(page==='home'){source('members',renderMembers,['member-status','home-members-status']);source('achievements',renderActivity,['activity-status']);source('events',renderEvents,['events-status','home-events-status']);source('competitions',renderCompetitions,['competition-status','home-competition-status']);homeLeaderboard()}
  if(page==='members'){renderRoster();source('members',renderMembers,['member-status','home-members-status'])}
  if(page==='pvm')loadLeaderboard();
  if(page==='events'){renderEvents();renderCompetitions();source('events',renderEvents,['events-status','home-events-status']);source('competitions',renderCompetitions,['competition-status','home-competition-status'])}
  if(page==='bingo')showBingo();
  window.scrollTo(0,0);
  if(moveFocus&&(!priorFocus.isConnected||oldPage.hidden)){
    const heading=$(page).querySelector('h1');
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}
  }
}
const motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
function motionEnabled(){
  if(motionQuery.matches||document.documentElement.classList.contains('motion-paused'))return false;
  try{return localStorage.getItem('rancour-landing-motion')!=='off'}catch{return true}
}
const routeMotion=createRouteTransitions({document,enabled:motionEnabled,commit:renderRoute,target:(route,scope)=>scope==='bingo'?$('bingo-content'):$(route.page)});
function navigate(){routeMotion.go(routeFromHash(location.hash))}
document.addEventListener('rancour-motion-change',()=>{if(!motionEnabled())routeMotion.cancelMotion()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)routeMotion.cancelMotion()});
motionQuery.addEventListener('change',()=>{if(!motionEnabled())routeMotion.cancelMotion()});
document.querySelector('a.skip').addEventListener('click',event=>{event.preventDefault();$('main').focus({preventScroll:true});$('main').scrollIntoView({block:'start'})});
window.addEventListener('hashchange',navigate);navigate();
function refreshVisible(){
  if(document.hidden)return;
  const page=routeFromHash(location.hash).page;
  if(page==='home'){
    source('members',renderMembers,['member-status','home-members-status']);
    source('achievements',renderActivity,['activity-status']);
    source('events',renderEvents,['events-status','home-events-status']);
    source('competitions',renderCompetitions,['competition-status','home-competition-status']);
    homeLeaderboard();
  }else if(page==='bingo')refreshBingo(false);
  else if(page==='events'){
    source('events',renderEvents,['events-status','home-events-status']);
    source('competitions',renderCompetitions,['competition-status','home-competition-status']);
  }else if(page==='members')source('members',renderMembers,['member-status','home-members-status']);
  else if(page==='pvm')loadLeaderboard();
}
setInterval(refreshVisible,45_000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshVisible()});
// Fetch only local server snapshots during idle time, not upstream data per
// browser. Skip eager payloads on low-bandwidth/data-saving connections.
if(!navigator.connection?.saveData&&!/2g/.test(navigator.connection?.effectiveType||'')){
  const warm=()=>prefetchBingo();
  if(typeof requestIdleCallback==='function')requestIdleCallback(warm,{timeout:2500});else setTimeout(warm,1200);
}
