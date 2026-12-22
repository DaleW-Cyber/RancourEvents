import { snapshotClient } from './snapshot-client.js';
import { showEventBuilder } from './event-builder.js';
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const add=(n,...children)=>{n.append(...children);return n};
const link=(text,href,cls)=>{const n=node('a',text,cls);n.href=href;return n};
const button=(text,click,cls)=>{const n=node('button',text,cls);n.type='button';n.onclick=click;return n};
const clean=v=>v===null||v===undefined||String(v).trim()===''||/^(?:-+|ERROR|N\/A)$/i.test(String(v).trim())||/^#(?:REF!|N\/A|DIV\/0!|VALUE!|ERROR!|NAME\?|NUM!|NULL!)$/i.test(String(v).trim())?'—':String(v);
const fmt=v=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('en-GB',{maximumFractionDigits:2}):clean(v);
const pct=v=>typeof v==='number'&&Number.isFinite(v)?fmt(v)+'%':'—';
const norm=v=>String(v??'').toLowerCase().trim().replace(/\s+/g,' ');
const empty=(text)=>node('p',text,'empty');
const state={view:'overview',team:'',data:{},pending:{},errors:{},boardStatus:'all',boardDifficulty:'',boardContent:'',itemSearch:'',itemContent:'',itemTile:'',itemPage:0,petSearch:'',petCategory:'',petStatus:''};
const views=['overview','board','stats','items','pets','builder'];
const active=()=>location.hash.slice(1).split('/')[0]==='bingo';
function panel(title,subtitle,cls=''){
  const el=node('article',undefined,'panel bingo-panel '+cls);
  const heading=add(node('div',undefined,'panel-heading'),add(node('div'),node('h2',title),...(subtitle?[node('p',subtitle)]:[])));
  el.append(heading);return el;
}
function select(label,opts,value,change){
  const s=node('select');s.setAttribute('aria-label',label);
  for(const [v,t] of opts){const o=node('option',t);o.value=v;s.append(o)}
  s.value=value;if(s.selectedIndex<0)s.selectedIndex=0;
  s.onchange=()=>change(s.value);return s;
}
function search(label,value,change){
  const n=node('input');n.type='search';n.placeholder=label;n.setAttribute('aria-label',label);n.value=value;
  n.oninput=()=>change(n.value);return n;
}
function table(headers,rows,total=null){
  if (!rows.length) return empty('No entries recorded.');
  const t=node('table'),head=node('thead'),body=node('tbody'),tr=node('tr');
  headers.forEach(h=>tr.append(node('th',clean(h))));head.append(tr);t.append(head,body);
  rows.forEach(row=>{const r=node('tr');row.forEach(v=>{const td=node('td');td.append(v instanceof Node?v:document.createTextNode(clean(v)));r.append(td)});body.append(r)});
  if(total&&total.some(v=>clean(v)!=='—')){const r=node('tr',undefined,'bingo-total');total.forEach(v=>r.append(node('td',clean(v))));body.append(r)}
  return add(node('div',undefined,'table-wrap'),t);
}
function meter(v){const bar=node('div',undefined,'bingo-meter');const fill=node('span');fill.style.width=Math.max(0,Math.min(100,Number(v)||0))+'%';bar.append(fill);return bar}
const teamLabel=t=>clean(t.name)==='—'?clean(t.number):t.name;
const complete=t=>t.progress!==null&&t.progress>=100;
const countComplete=t=>t.tiles.filter(complete).length;
const teamUrl=t=>'#bingo/board/'+encodeURIComponent(t.id);
const data=kind=>state.data[kind]?.data;
function summaryStat(label,value,note){return add(node('article'),node('span',label),node('strong',value),node('small',note))}
function renderOverview(event,stats){
  const teams=event.teams.slice().sort((a,b)=>countComplete(b)-countComplete(a)||(b.score??-1)-(a.score??-1));
  const tiles=teams.reduce((n,t)=>n+t.tiles.length,0),done=teams.reduce((n,t)=>n+countComplete(t),0);
  const cards=add(node('div',undefined,'stats bingo-summary'),summaryStat('Teams',fmt(teams.length),'Event roster'),summaryStat('Players',fmt(teams.reduce((n,t)=>n+t.roster.length,0)),'Registered on team boards'),summaryStat('Completed tiles',fmt(done)+' / '+fmt(tiles),'Across all boards'),summaryStat('Drop records',fmt(teams.reduce((n,t)=>n+t.drops.length,0)),'Recorded in team sheets'));
  const standings=panel('Team standings','Ranked by completed tiles, then average progress');
  const grid=node('div',undefined,'bingo-team-grid');
  teams.forEach((t,i)=>{
    const a=link('',teamUrl(t),'bingo-team-card');
    a.append(add(node('div',undefined,'bingo-team-top'),node('span',t.number,'eyebrow'),node('span','#'+(i+1),'tag')),node('h3',teamLabel(t)),add(node('div',undefined,'bingo-team-score'),node('strong',pct(t.score)),node('span',countComplete(t)+' / '+t.tiles.length+' tiles')),meter(t.score),node('span','View team board →','text-link'));
    grid.append(a);
  });
  standings.append(teams.length?grid:empty('No teams have been recorded.'));
  const bounties=panel('Bounty leaders','Event bounty tracker');
  const bg=node('div',undefined,'bingo-bounty-grid');
  event.bounties.forEach(b=>{
    const names=b.leaders.map(l=>[clean(l.name),l.team].filter(Boolean).join(' · ')).join(', ');
    bg.append(add(node('div',undefined,'bingo-bounty'),node('span',b.name,'bingo-bounty-name'),node('strong',b.leadingValue>0?fmt(b.leadingValue)+' '+b.unit:'—'),node('small',names||'No recorded leader'),...(b.prize?[node('span',clean(b.prize)+'m GP prize','tag')]:[])));
  });
  bounties.append(event.bounties.length?bg:empty('No bounties recorded.'));
  const top=panel('Event statistics','Team and individual results from the event workbook');
  if (stats?.teamPanels?.length) {
    const first=stats.teamPanels[0];top.append(table(first.headers,validRows(first.rows),first.total));
  } else top.append(empty(state.errors.stats?'Statistics temporarily unavailable.':'Loading event statistics…'));
  top.append(link('View all statistics →','#bingo/stats','text-link bingo-more'));
  const signup=panel('Event signups','Signups, buy-in evidence and drop verification remain in Rancour’s Discord.');
  return add(node('div',undefined,'bingo-stack'),cards,standings,add(node('div',undefined,'bingo-two-col'),top,bounties),signup);
}
function validRows(rows){return rows.filter(r=>r.length>1&&clean(r[1])!=='—'&&clean(r[1])!=='Rows - Values'&&r.slice(2).some(v=>clean(v)!=='—'))}
function contentOptions(values,label){return [['',label],...[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b)).map(v=>[v,v])]}
function renderBoard(event){
  const teams=event.teams;
  const t=teams.find(t=>t.id===state.team)||teams[0];if(!t)return empty('No team boards available.');
  state.team=t.id;
  const controls=panel('Team board',teamLabel(t)+' · '+t.number);
  const teamSelect=select('Choose team',teams.map(t=>[t.id,teamLabel(t)+' · '+t.number]),t.id,id=>{location.hash='bingo/board/'+encodeURIComponent(id)});
  const boardToolbar=add(node('div',undefined,'toolbar bingo-board-toolbar'),teamSelect,
    select('Tile completion',[['all','All tiles'],['complete','Completed'],['started','In progress'],['not-started','Not started']],state.boardStatus,v=>{state.boardStatus=v;drawTiles()}),
    select('Difficulty',contentOptions(t.tiles.map(tile=>tile.difficulty),'All difficulties'),state.boardDifficulty,v=>{state.boardDifficulty=v;drawTiles()}),
    select('Content',contentOptions(t.tiles.map(tile=>tile.content),'All content'),state.boardContent,v=>{state.boardContent=v;drawTiles()}));
  const summary=add(node('div',undefined,'bingo-board-summary'),add(node('div'),node('strong',pct(t.score)),node('span',' average progress')),add(node('div'),node('strong',countComplete(t)+' / '+t.tiles.length),node('span',' completed tiles')),meter(t.score));
  const legend=add(node('div',undefined,'bingo-legend'),node('span','Completed'),node('span','In progress'),node('span','Not started'));
  const grid=node('div',undefined,'bingo-board'),resultCount=node('p',undefined,'source-status');
  function drawTiles(){
    grid.replaceChildren();
    const matches=t.tiles.filter(tile=>{
      const status=complete(tile)?'complete':tile.progress>0?'started':'not-started';
      return (state.boardStatus==='all'||state.boardStatus===status)&&(!state.boardDifficulty||tile.difficulty===state.boardDifficulty)&&(!state.boardContent||tile.content===state.boardContent);
    });
    resultCount.textContent=matches.length===t.tiles.length?'':matches.length+' of '+t.tiles.length+' tiles match';
    matches.slice().sort((a,b)=>(a.id??0)-(b.id??0)).forEach(tile=>{
      const status=complete(tile)?'complete':tile.progress>0?'started':'not-started';
      const el=button('',()=>openTile(t,tile),'bingo-tile '+status);
      el.setAttribute('aria-label','Tile '+tile.id+': '+tile.title+', '+pct(tile.progress));
      el.append(add(node('div',undefined,'bingo-tile-top'),node('span','#'+tile.id),node('span',tile.difficulty||tile.type||'—')),node('span',clean(tile.content),'bingo-tile-content'),node('strong',clean(tile.title)),add(node('div',undefined,'bingo-tile-bottom'),node('span',pct(tile.progress)),meter(tile.progress)));
      grid.append(el);
    });
    if(!matches.length)grid.append(empty('No matching tiles.'));
  }
  drawTiles();controls.append(boardToolbar,summary,legend,resultCount,grid);
  const roster=panel('Team roster',t.roster.length+' players');
  roster.append(table(['RuneScape name','Rank','Drop points','EHB gained'],t.roster.map(r=>[r.name,r.rank,r.dropPoints,r.ehbGained])));
  const drops=panel('Recent drops','Latest 10 records from the team sheet');
  drops.append(table(['Drop','Member','Tile'],t.drops.slice(0,10).map(d=>[d.drop,d.member,d.tile])));
  return add(node('div',undefined,'bingo-stack'),controls,add(node('div',undefined,'bingo-two-col'),roster,drops));
}
function matchesTile(d,t){
  if(d.tileId!==null)return d.tileId===t.id;
  const ref=norm(d.tile);
  if(!ref)return false;
  if([norm(t.title),String(t.id),'tile '+t.id,'#'+t.id,norm(t.content+' - '+t.title)].includes(ref))return true;
  const match=ref.match(/^tile\s*#?\s*(\d+)\b/i);
  return !!match&&Number(match[1])===t.id;
}
function openTile(team,tile){
  const dialog=$('bingo-tile-dialog'),box=$('bingo-tile-content');
  $('bingo-tile-title').textContent=clean(tile.title);
  box.replaceChildren(node('p',teamLabel(team)+' · Tile '+tile.id+' · '+[tile.content,tile.difficulty,tile.type].filter(Boolean).join(' · '),'subtle bingo-tile-meta'),
    add(node('div',undefined,'bingo-dialog-progress'),node('strong',pct(tile.progress)),meter(tile.progress)),
    node('h3','Rule'),node('p',clean(tile.rule),'bingo-rule'));
  box.append(node('h3','Requirements'));
  const r=tile.requirements;
  if(r?.rows?.length)box.append(table(r.columns,r.rows.map(r=>[r.item,r.value1,r.value2])));
  else box.append(empty('No additional requirements recorded.'));
  const drops=team.drops.filter(d=>matchesTile(d,tile));
  box.append(node('h3','Contributing drops'),table(['Drop','Member','Record'],drops.map(d=>[d.drop,d.member,d.dropNumber])));
  if(!dialog.open){dialog.showModal();document.body.classList.add('bingo-modal-open')}
  dialog.scrollTop=0;
}
$('bingo-tile-close').onclick=()=>$('bingo-tile-dialog').close();
$('bingo-tile-dialog').addEventListener('close',()=>document.body.classList.remove('bingo-modal-open'));
$('bingo-tile-dialog').addEventListener('click',e=>{if(e.target===$('bingo-tile-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()}});
function renderStats(stats){
  const root=node('div',undefined,'bingo-stack');
  for(const [label,panels] of [['Team statistics',stats.teamPanels],['Individual statistics',stats.individualPanels]]){
    const grid=node('div',undefined,'bingo-stat-grid');
    const defaults=label==='Team statistics'?['Tiles earned','Team EHB','Pet drops','GP made (verified drops)','Spoon metric']:['Drop points earned – individual','EHB – individual','Pet drops – individual','GP made (verified drops) – individual'];
    panels.forEach((p,i)=>{const card=panel(clean(p.title)==='—'?(defaults[i]||label):clean(p.title),p.note);card.append(table(p.headers,validRows(p.rows),p.total));grid.append(card)});
    root.append(node('h2',label,'bingo-section-title'),grid);
  }
  return root;
}
function renderItems(items,pets=false){
  const catalogue=panel(pets?'Eligible pets':'Item catalogue',pets?'Pet drop rates and event inclusion rules':'Drop points and item values from the event workbook');
  const content=node('div'),pagination=node('div',undefined,'pagination'),per=35;
  const all=pets?items.pets:items.items;
  const controls=node('div',undefined,'toolbar');
  function draw(){
    const searchTerm=norm(pets?state.petSearch:state.itemSearch);
    const rows=all.filter(i=>pets?(!state.petCategory||i.category===state.petCategory)&&(!state.petStatus||i.status===state.petStatus)&&norm([i.name,i.category,i.dropRate,i.status].join(' ')).includes(searchTerm):(!state.itemContent||i.content===state.itemContent)&&(!state.itemTile||String(i.tile)===state.itemTile)&&norm([i.item,i.content,i.tileName].join(' ')).includes(searchTerm));
    state.itemPage=Math.min(state.itemPage,Math.max(0,Math.ceil(rows.length/per)-1));
    const start=state.itemPage*per;
    content.replaceChildren(table(pets?['Pet','Category','Drop rate','Inclusion']:['Item','Tile','Content','Drop points','Workbook price'],rows.slice(start,start+per).map(i=>pets?[i.name,i.category,i.dropRate,i.status]:[i.item,'#'+i.tile+' · '+i.tileName,i.content,i.dropPoints,i.price])));
    const prev=button('← Previous',()=>{state.itemPage--;draw()}),next=button('Next →',()=>{state.itemPage++;draw()});
    prev.disabled=state.itemPage===0;next.disabled=start+per>=rows.length;
    pagination.replaceChildren(prev,node('span',rows.length?(start+1)+'–'+Math.min(start+per,rows.length)+' of '+rows.length:'0 results'),next);
  }
  const changed=(key,v)=>{state[key]=v;state.itemPage=0;draw()};
  if(pets){
    controls.append(search('Search pets…',state.petSearch,v=>changed('petSearch',v)),select('Pet category',contentOptions(all.map(i=>i.category),'All categories'),state.petCategory,v=>changed('petCategory',v)),select('Eligibility',contentOptions(all.map(i=>i.status),'All eligibility statuses'),state.petStatus,v=>changed('petStatus',v)));
  }else{
    const tiles=[...new Set(all.map(i=>i.tile).filter(Number.isFinite))].sort((a,b)=>a-b);
    controls.append(search('Search items…',state.itemSearch,v=>changed('itemSearch',v)),select('Content',contentOptions(all.map(i=>i.content),'All content'),state.itemContent,v=>changed('itemContent',v)),select('Tile',[['','All tiles'],...tiles.map(n=>[String(n),'Tile '+n])],state.itemTile,v=>changed('itemTile',v)));
  }
  catalogue.append(controls,content,pagination);draw();return catalogue;
}
function render(){
  if(!active()||state.view==='builder')return;
  const event=data('event'),kind=state.view==='overview'||state.view==='board'?'event':state.view==='stats'?'stats':'items';
  $('bingo-event-title').textContent=event?clean(event.workbookTitle||event.title):state.errors.event?'Event details temporarily unavailable.':'Loading event information…';
  const relevant=state.view==='overview'?['event','stats']:kind==='event'?['event']:[kind,'event'];
  const current=state.data[kind];
  const notes=[];
  if(relevant.some(k=>state.errors[k]))notes.push('Some event data is temporarily unavailable.');
  if(relevant.some(k=>state.data[k]?.stale))notes.push('Showing last available snapshot.');
  if(current?.updatedAt)notes.push('Snapshot '+new Date(current.updatedAt).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}));
  if(current?.data?.refreshedAt)notes.push('Source updated '+new Date(current.data.refreshedAt).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}));
  if(relevant.some(k=>state.pending[k]||state.data[k]?.refreshing))notes.push(data(kind)?'Checking snapshot…':'Preparing snapshot…');
  $('bingo-status').textContent=notes.join(' · ');
  const renderKey=JSON.stringify([state.view,state.team,...relevant.map(k=>[state.data[k]?.updatedAt||data(k)?.refreshedAt||null,!!state.errors[k]])]);
  if(state.lastRenderKey===renderKey)return;state.lastRenderKey=renderKey;
  if(!data(kind)){$('bingo-content').replaceChildren(empty(state.errors[kind]?'Unable to load this bingo view. Use Refresh data to retry.':'Loading bingo…'));return}
  let root;
  if(state.view==='overview')root=renderOverview(event,data('stats'));
  if(state.view==='board')root=renderBoard(event);
  if(state.view==='stats')root=renderStats(data('stats'));
  if(state.view==='items'||state.view==='pets')root=renderItems(data('items'),state.view==='pets');
  const focused=document.activeElement;const label=focused?.getAttribute('aria-label');
  const preserve=label&&$('bingo-content').contains(focused);
  const range=preserve&&focused instanceof HTMLInputElement?[focused.selectionStart,focused.selectionEnd]:null;
  $('bingo-content').replaceChildren(root);
  if(preserve){const replacement=[...root.querySelectorAll('[aria-label]')].find(el=>el.getAttribute('aria-label')===label);if(replacement){replacement.focus({preventScroll:true});if(range&&typeof replacement.setSelectionRange==='function'){try{replacement.setSelectionRange(...range)}catch{}}}}
}
async function read(kind,force=false){
  const path='bingo/'+kind;
  const cached=snapshotClient.peek(path);
  if(cached&&!state.data[kind])state.data[kind]={...cached,at:Date.now()};
  if(state.pending[kind])return state.pending[kind];
  if(!force&&state.data[kind]&&Date.now()-state.data[kind].at<30_000)return;
  state.pending[kind]=(async()=>{
    try{
      const payload=await snapshotClient.read(path,{force});
      state.data[kind]={...payload,at:Date.now()};delete state.errors[kind];
    }catch{state.errors[kind]=true;if(state.data[kind])state.data[kind].stale=true}
  })();
  try{await state.pending[kind]}finally{delete state.pending[kind]}
}
export async function refreshBingo(force=true){
  if(!active()||state.view==='builder')return;
  const kinds=state.view==='overview'?['event','stats']:state.view==='board'?['event']:state.view==='stats'?['event','stats']:['event','items'];
  const pending=kinds.map(k=>read(k,force).then(()=>render()));
  render();await Promise.all(pending);render();
}
export function prefetchBingo(){
  for(const kind of ['event','stats','items'])void read(kind).then(()=>{if(active())render()});
}
export function showBingo(){
  const [,sub,team]=location.hash.slice(1).split('/');
  const next=views.includes(sub)?sub:'overview';
  if(next!==state.view)state.itemPage=0;
  if(next==='board'&&team&&/^team-\d+$/.test(team)&&team!==state.team){state.team=team;state.boardDifficulty='';state.boardContent='';state.boardStatus='all'}
  state.view=next;
  for(const a of document.querySelectorAll('[data-bingo-tab]')){const selected=a.dataset.bingoTab===next;a.classList.toggle('active',selected);if(selected)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
  $('bingo-refresh').hidden=next==='builder';
  if(next==='builder'){
    state.lastRenderKey=null;
    $('bingo-event-title').textContent='Design and test a new event';
    $('bingo-status').textContent='';
    showEventBuilder($('bingo-content'));
    return;
  }
  refreshBingo(false);
}
$('bingo-refresh').onclick=()=>refreshBingo();
