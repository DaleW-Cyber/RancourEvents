import {VERSION,RULE_TYPES,MAX_RULES,id,newDraft,newRule,newTile,normaliseDraft,copyDraft,clippedTiles,resizeDraft,swapTiles,duplicateTile,tileIssues,readiness,scoreBoard,describeRule,draftFromArchive} from './event-model.js';
import {snapshotClient} from './snapshot-client.js';
import {createCatalogue,filterOptions,addSetItem} from './event-catalogue.js';
const STORAGE='rancour-event-drafts-v1',MAX_DRAFTS=20,TEST_TEAM='preview-team';
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const add=(n,...children)=>{n.append(...children);return n};
const btn=(text,action,cls='')=>{const b=node('button',text,cls);b.type='button';b.onclick=action;return b};
const section=(head,sub)=>add(node('article',undefined,'panel builder-panel'),add(node('div',undefined,'panel-heading'),add(node('div'),node('h2',head),...(sub?[node('p',sub)]:[]))));
const label=(name,control)=>add(node('label',undefined,'builder-field'),node('span',name),control);
function input(value,onInput,{type='text',maxLength=200,min,max,placeholder}={}){
 const n=node('input');n.type=type;n.value=value;
 if(type==='text')n.maxLength=maxLength;
 if(min!==undefined)n.min=min;if(max!==undefined)n.max=max;if(placeholder)n.placeholder=placeholder;
 n.oninput=()=>onInput(type==='number'?(Number.isSafeInteger(n.valueAsNumber)?Math.max(min??0,Math.min(max??Number.MAX_SAFE_INTEGER,n.valueAsNumber)):min??0):n.value);
 if(type==='number')n.onchange=()=>{n.value=String(Number.isSafeInteger(n.valueAsNumber)?Math.max(min??0,Math.min(max??Number.MAX_SAFE_INTEGER,n.valueAsNumber)):min??0)};
 return n;
}
function select(options,value,onChange){const s=node('select');for(const [v,t] of options){const o=node('option',t);o.value=v;s.append(o)}s.value=String(value);s.onchange=()=>onChange(s.value);return s}
function area(value,onInput,max=5000){const t=node('textarea');t.value=value;t.maxLength=max;t.rows=3;t.oninput=()=>onInput(t.value);return t}
function check(name,value,onChange){const n=node('input');n.type='checkbox';n.checked=value;n.onchange=()=>onChange(n.checked);return add(node('label',undefined,'builder-check'),n,node('span',name))}
const state={drafts:[],current:null,selected:0,preview:false,ledger:[],loaded:false,storageOK:true,storageReadFailed:false,notice:'',catalogue:createCatalogue(null),catalogueStatus:'loading',cataloguePending:null,pickers:[],root:null,move:null,settingsOpen:false};
const draft=()=>state.drafts.find(d=>d.id===state.current);
function restore(){
 if(state.loaded)return;state.loaded=true;
 try{
  const raw=localStorage.getItem(STORAGE);
  if(raw){const data=JSON.parse(raw);if(data?.version!==VERSION||!Array.isArray(data.drafts))throw Error('Invalid draft storage');const restored=data.drafts.slice(0,MAX_DRAFTS).map(normaliseDraft);if(new Set(restored.map(d=>d.id)).size!==restored.length)throw Error('Duplicate draft IDs');state.drafts=restored;state.current=state.drafts.some(d=>d.id===data.current)?data.current:state.drafts[0]?.id;}
 }catch{state.storageOK=false;state.storageReadFailed=true;state.notice='Saved drafts could not be read. Export your work before closing this page.'}
 if(!state.drafts.length){const d=newDraft();state.drafts=[d];state.current=d.id}
}
function save(){
 try{if(state.storageReadFailed)return false;localStorage.setItem(STORAGE,JSON.stringify({version:VERSION,current:state.current,drafts:state.drafts}));state.storageOK=true;return true}
 catch{state.storageOK=false;return false}
}
function message(text){state.notice=text;if(state.root?.isConnected){const n=state.root.querySelector('.builder-notice');if(n)n.textContent=text}}
function change(note){
 const ok=save();const n=state.root?.querySelector('.builder-saved');if(n)n.textContent=ok?'Saved on this browser':'Not saved — export a copy';
 if(note)message(note);updatePreview();
}
function switchDraft(i){state.current=i;state.selected=0;state.ledger=[];state.preview=false;state.move=null;save();render()}
function addDraft(d){if(state.drafts.length>=MAX_DRAFTS){message('Draft limit reached. Export and remove a draft first.');return}state.drafts.push(d);switchDraft(d.id);message('Draft created. Nothing has been published.')}
function currentRoot(){return state.root?.isConnected&&location.hash.slice(1).split('/').slice(0,2).join('/')==='bingo/builder'}
function updatePreview(){
 if(!currentRoot())return;
 const d=draft(),score=scoreBoard(d,state.ledger,TEST_TEAM),issues=readiness(d),valid=d.tiles.filter(t=>!tileIssues(t).length).length;
 const cells=state.root.querySelectorAll('.builder-tile');
 cells.forEach((el,i)=>{
  const t=d.tiles[i],s=score.tiles[i],ready=!tileIssues(t).length;
  el.classList.toggle('selected',i===state.selected);el.classList.toggle('ready',ready);el.classList.toggle('complete',state.preview&&s.complete);
  el.setAttribute('aria-pressed',String(state.selected===i));el.setAttribute('aria-label','Tile '+(i+1)+': '+(t.title||'Empty')+(state.preview?', '+Math.floor(s.progress*100)+'% complete':''));
  el.querySelector('.builder-tile-name').textContent=t.title||'Add tile';el.querySelector('.builder-tile-content').textContent=t.content||'';
  el.querySelector('.builder-tile-meta').textContent=state.preview?Math.floor(s.progress*100)+'%':ready?t.points+' pts':t.title?'Needs rules':'';
  el.querySelector('.builder-progress').style.width=(state.preview?s.progress*100:0)+'%';
 });
 const read=state.root.querySelector('.builder-readiness');if(read)read.textContent=valid+' / '+d.tiles.length+' tiles configured';
 const stat=state.root.querySelector('.builder-score');if(stat)stat.textContent=score.complete+' / '+d.tiles.length+' completed · '+score.lines+' lines · '+score.score+' score';
 const readyStatus=state.root.querySelector('.builder-validation');if(readyStatus)readyStatus.textContent=issues.length?issues[0]+(issues.length>1?' ('+issues.length+' checks remaining)':''):'Configuration valid — ready for staff review';
 const option=state.root.querySelector('.builder-draft-select option:checked');if(option)option.textContent=d.title||'Untitled Bingo';
 const ruleSummary=state.root.querySelectorAll('.builder-rule-summary');ruleSummary.forEach((el,i)=>{const r=d.tiles[state.selected].rules[i];if(r)el.textContent=describeRule(r)});
}
function dialog(title,content){
 const dialog=node('dialog',undefined,'builder-dialog');dialog.append(add(node('div',undefined,'dialog-heading'),node('h2',title),btn('Close',()=>dialog.close())),content);
 dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();return dialog;
}
function transfer(){
 const content=node('div',undefined,'builder-transfer'),t=node('textarea');t.rows=13;t.setAttribute('aria-label','Event template JSON');t.value=JSON.stringify(normaliseDraft(draft()),null,2);
 const status=node('p','Copy this template to keep a backup, or paste an exported template to import a new draft.');
 const copy=btn('Copy template',async()=>{try{await navigator.clipboard.writeText(t.value);status.textContent='Template copied.'}catch{t.select();status.textContent='Select and copy the template manually.'}});
 const importButton=btn('Import as new draft',()=>{
  try{
   if(t.value.length>2_000_000)throw Error('Template is too large');
   if(state.drafts.length>=MAX_DRAFTS)throw Error('Draft limit reached');
   const d=copyDraft(normaliseDraft(JSON.parse(t.value)));addDraft(d);win.close()
  }catch(e){status.textContent=e.message||'Invalid template'}
 },'primary');
 content.append(t,add(node('div',undefined,'builder-actions'),copy,importButton),status);
 const win=dialog('Import / export template',content);
}
async function archiveClone(button){
 button.disabled=true;button.textContent='Reading archive…';
 try{const result=await snapshotClient.read('bingo/event');if(!currentRoot())return;addDraft(draftFromArchive(result.data));message('Archive copied as a template. Review every rule; old results and team rosters were not copied.')}
 catch(e){message('Could not copy the archive. '+(e.message||'Try again shortly.'))}
 finally{button.disabled=false;button.textContent='Copy archived board'}
}
function metadata(d){
 const p=section('Event settings');
 const details=node('details',undefined,'builder-settings');details.open=state.settingsOpen;details.ontoggle=()=>{state.settingsOpen=details.open};
 const summary=add(node('summary'),node('strong','Event settings'),node('span','Dates, team size, buy-in and scoring'));
 const fields=add(node('div',undefined,'builder-fields'),
  label('Event name',input(d.title,v=>{d.title=v;change()},{maxLength:100})),
  label('Start date',input(d.start,v=>{d.start=v;change()},{type:'date'})),
  label('End date',input(d.end,v=>{d.end=v;change()},{type:'date'})),
  label('Minimum team size',input(d.minTeam,v=>{d.minTeam=v;change()},{type:'number',min:1,max:100})),
  label('Maximum team size',input(d.maxTeam,v=>{d.maxTeam=v;change()},{type:'number',min:1,max:100})),
  label('Buy-in (GP)',input(d.buyIn,v=>{d.buyIn=v;change()},{type:'number',min:0,max:Number.MAX_SAFE_INTEGER})),
  label('Scoring',select([['points','Tile points'],['tiles','Completed tile count']],d.scoring,v=>{d.scoring=v;change()})),
  label('Bonus per completed line',input(d.lineBonus,v=>{d.lineBonus=v;change()},{type:'number',min:0,max:100000})));
 p.querySelector('.panel-heading').remove();p.append(fields,check('Require buy-in screenshot',d.buyInProof,v=>{d.buyInProof=v;change()}),label('Event instructions',area(d.rulesText,v=>{d.rulesText=v;change()})));
 return add(details,summary,p);
}
function board(d){
 const p=section('Board layout',state.preview?'Test mode — no real scores are changed.':'Select a tile to configure it. Drag tiles to rearrange them.');
 const opts=Array.from({length:9},(_,i)=>[String(i+2),String(i+2)]);
 const rows=select(opts,d.rows,()=>{}),cols=select(opts,d.cols,()=>{});
 const apply=btn('Resize',()=>{
  const r=Number(rows.value),c=Number(cols.value),removed=clippedTiles(d,r,c);
  if(r===d.rows&&c===d.cols)return;
  if(removed.length&&!confirm('Resize will remove '+removed.length+' configured tile(s). Export a template first if you want to keep them. Continue?'))return;
  const next=resizeDraft(d,r,c);state.drafts[state.drafts.indexOf(d)]=next;state.selected=0;state.ledger=[];state.move=null;save();render()
 });
 const layout=add(node('div',undefined,'builder-layout-tools'),label('Rows',rows),label('Columns',cols),apply,btn(state.preview?'Edit board':'Test scoring',()=>{state.preview=!state.preview;state.move=null;render()},state.preview?'active':''));
 const grid=node('div',undefined,'builder-grid');grid.style.setProperty('--columns',String(d.cols));grid.style.minWidth=Math.max(0,d.cols*82)+'px';
 d.tiles.forEach((t,i)=>{
  const cell=btn('',()=>{
   if(state.move!==null){const next=swapTiles(d,state.move,i);state.drafts[state.drafts.indexOf(d)]=next;state.move=null;state.selected=i;save();render();return}
   state.selected=i;render();
  },'builder-tile');
  cell.draggable=!state.preview;cell.ondragstart=e=>{e.dataTransfer.setData('text/plain',String(i));e.dataTransfer.effectAllowed='move';state.move=i};
  cell.ondragover=e=>{if(state.move!==null){e.preventDefault();e.dataTransfer.dropEffect='move'}};
  cell.ondragend=()=>{state.move=null};
  cell.ondrop=e=>{e.preventDefault();if(state.move===null)return;const next=swapTiles(d,state.move,i);state.drafts[state.drafts.indexOf(d)]=next;state.move=null;state.selected=i;save();render()};
  cell.append(node('span',String(i+1).padStart(2,'0'),'builder-tile-number'),node('span','','builder-tile-content'),node('strong','','builder-tile-name'),node('small','','builder-tile-meta'),add(node('div',undefined,'builder-tile-track'),node('div',undefined,'builder-progress')));
  grid.append(cell);
 });
 const status=add(node('div',undefined,'builder-board-status'),node('span','','builder-readiness'),node('span','','builder-score'));
 p.append(layout,add(node('div',undefined,'builder-grid-scroll'),grid),status);
 return p;
}
// Native dropdowns work with keyboard, touch and accessibility tooling. Search
// only filters options. Custom values remain editable, including legacy drafts.
function cataloguePicker(name,getValue,onChange,getOptions,{search=true,scope=null,maxLength=200}={}){
 const box=node('div',undefined,'builder-field builder-picker'),caption=node('span',name);
 const dropdown=node('select');dropdown.setAttribute('aria-label',name);
 const searchInput=input('',()=>refresh(),{type:'text',maxLength:100,placeholder:'Search '+name.toLowerCase()+'…'});
 searchInput.classList.add('builder-picker-search');searchInput.setAttribute('aria-label','Search '+name.toLowerCase());
 const customInput=input(getValue(),v=>{onChange(v);},{maxLength,placeholder:'Enter custom '+name.toLowerCase()+'…'});
 customInput.setAttribute('aria-label','Custom '+name.toLowerCase());customInput.hidden=true;
 const note=node('small','','builder-picker-note');note.setAttribute('aria-live','polite');
 let custom=false,all=false;
 const scopeCheck=scope?check('Include all items',false,v=>{all=v;refresh()}):null;
 if(scopeCheck)scopeCheck.classList.add('builder-picker-scope');
 function refresh(){
  const value=getValue()||'',options=getOptions(all),result=filterOptions(options,searchInput.value,value);
  const available=Array.isArray(options)&&options.length>0;
  const opts=[['','Select '+name.toLowerCase()+'…'],...result.values.map(v=>['value:'+v,v]),['custom:','Custom entry…']];
  dropdown.replaceChildren(...opts.map(([v,t])=>{const o=node('option',t);o.value=v;return o}));
  dropdown.value=custom?'custom:':value?'value:'+value:'';
  searchInput.hidden=!search||!available;
  if(scopeCheck)scopeCheck.hidden=!scope();
  customInput.hidden=!custom;
  note.textContent=!available?(state.catalogueStatus==='loading'?'Loading catalogue · custom entry available':state.catalogueStatus==='error'?'Catalogue unavailable · custom entry available':'No matching catalogue entries · custom entry available'):searchInput.value?result.matching+' matching option'+(result.matching===1?'':'s'):'';
 }
 dropdown.onchange=()=>{
  if(dropdown.value==='custom:'){custom=true;customInput.value=getValue()||'';refresh();customInput.focus();return}
  custom=false;
  onChange(dropdown.value.startsWith('value:')?dropdown.value.slice(6):'');refresh();
 };
 box.append(caption,...(scopeCheck?[scopeCheck]:[]),searchInput,dropdown,customInput,note);
 box.resetPicker=()=>{custom=false;customInput.value='';searchInput.value='';refresh()};
 state.pickers.push(refresh);refresh();return box;
}
function refreshPickers(){for(const refresh of state.pickers)refresh()}
function itemPicker(name,t,getValue,onChange){
 return cataloguePicker(name,getValue,onChange,all=>state.catalogue.itemsFor(t.content,all),{scope:()=>state.catalogue.hasContent(t.content)});
}
function setEditor(t,r){
 const holder=node('div',undefined,'builder-set'),items=node('div',undefined,'builder-set-items');
 let candidate='';
 const picker=itemPicker('Set item',t,()=>candidate,v=>{candidate=v;}); 
 const addItem=btn('Add item',()=>{
  const next=addSetItem(r.items,candidate);if(next===r.items){message(candidate?'Item already added or set limit reached.':'Choose an item first.');return}
  r.items=next;candidate='';change();draw();picker.resetPicker();
 },'primary');
 function draw(){
  items.replaceChildren();
  if(!r.items.length)items.append(node('small','No items selected','builder-picker-note'));
  for(const item of r.items){
   const remove=btn('×',()=>{r.items=r.items.filter(v=>v!==item);change();draw()});remove.setAttribute('aria-label','Remove '+item);
   items.append(add(node('div',undefined,'builder-set-item'),node('span',item),remove))
  }
 }
 draw();holder.append(node('span','Required set items','builder-set-heading'),items,picker,add(node('div',undefined,'builder-set-actions'),addItem));return holder;
}
function makeRuleEditor(d,t,r,i){
 const row=node('div',undefined,'builder-rule'),title=add(node('div',undefined,'builder-rule-head'),node('strong','Requirement '+(i+1)),btn('Remove',()=>{if(t.rules.length>1){t.rules.splice(i,1);save();render()}}));
 title.lastChild.disabled=t.rules.length===1;
 const kind=select(Object.entries(RULE_TYPES),r.type,v=>{const next=newRule(v);if(['category','kc'].includes(v)&&t.content)next.target=t.content;t.rules[i]=next;save();render()});
 row.append(title,label('Rule type',kind));
 if(r.type==='set'){
  row.append(setEditor(t,r));
 }else{
  const names={drop:'Item name',category:'Eligible drop content',kc:'Boss / activity',points:'Points category',manual:'Verification objective'};
  const updateTarget=v=>{r.target=v;if(!t.title.trim()&&v.trim()){t.title=v.slice(0,100);const name=state.root.querySelector('.builder-tile-title');if(name)name.value=t.title}change()};
  if(r.type==='drop')row.append(itemPicker(names[r.type],t,()=>r.target,updateTarget));
  else if(['category','kc','points'].includes(r.type))row.append(cataloguePicker(names[r.type],()=>r.target,updateTarget,()=>state.catalogue.contents));
  else row.append(label(names[r.type],input(r.target,updateTarget)));

  row.append(label('Required quantity',input(r.quantity,v=>{r.quantity=v;change()},{type:'number',min:1,max:1_000_000_000})));
 }
 row.append(node('p','','builder-rule-summary'));return row;
}
function editor(d){
 const t=d.tiles[state.selected],p=section('Tile '+(state.selected+1),state.move!==null?'Select a destination tile to swap positions.':'Configure the objective and how the tile is completed.');
 const title=input(t.title,v=>{t.title=v;change()},{maxLength:100});title.classList.add('builder-tile-title');
 const content=cataloguePicker('Content / boss',()=>t.content,v=>{t.content=v.slice(0,100);if(!t.title.trim()&&v.trim()){t.title=v.slice(0,100);title.value=t.title}change();refreshPickers()},()=>state.catalogue.contents,{maxLength:100});
 const fields=add(node('div',undefined,'builder-fields tile-fields'),content,label('Tile name',title),label('Difficulty',select(['Easy','Normal','Hard','Elite','RNG'].map(v=>[v,v]),t.difficulty,v=>{t.difficulty=v;change()})),label('Tile points',input(t.points,v=>{t.points=v;change()},{type:'number',min:0,max:100000})));
 p.append(fields,label('Instructions / notes',area(t.notes,v=>{t.notes=v;change()},1000)),label('Completion logic',select([['all','ALL requirements must be met (AND)'],['any','ANY requirement completes the tile (OR)']],t.mode,v=>{t.mode=v;change()})));
 t.rules.forEach((r,i)=>p.append(makeRuleEditor(d,t,r,i)));
 const addRule=btn('+ Add requirement',()=>{if(t.rules.length<MAX_RULES){t.rules.push(newRule());save();render()}});
 addRule.disabled=t.rules.length>=MAX_RULES;
 const move=btn(state.move!==null?'Cancel move':'Move / swap tile',()=>{state.move=state.move!==null?null:state.selected;render()});
 const duplicate=btn('Copy to next empty',()=>{
  const pos=d.tiles.findIndex((v,i)=>i!==state.selected&&!v.title&&!v.content&&!v.notes&&!v.rules.some(r=>r.target||r.items.length));
  if(pos<0){message('No empty tile is available.');return}d.tiles[pos]=duplicateTile(t);state.selected=pos;save();render();
 });
 const clear=btn('Clear tile',()=>{if(!confirm('Clear this tile and its requirements?'))return;d.tiles[state.selected]=newTile();state.ledger=state.ledger.filter(e=>e.tileId!==t.id);save();render()});
 p.append(add(node('div',undefined,'builder-actions'),addRule,move,duplicate,clear));
 return p;
}
function simulator(d){
 const t=d.tiles[state.selected],p=section('Simulate tile '+(state.selected+1),'Test events are temporary and are never sent to the bot or server.');
 const result=scoreBoard(d,state.ledger,TEST_TEAM).tiles[state.selected];
 const addEvidence=(r,target,amount)=>{
  state.ledger.push({id:id(),eventId:d.id,tileId:t.id,teamId:TEST_TEAM,verified:true,type:r.type==='category'||r.type==='set'?'drop':r.type,target,content:r.type==='category'?r.target:t.content,amount});
  render();
 };
 t.rules.forEach((r,i)=>{
  const res=result.requirements[i],block=add(node('div',undefined,'builder-rule'),node('strong',describeRule(r)),node('p',res.count+' / '+res.target+' · '+Math.floor(res.progress*100)+'%'));
  if(r.type==='set'){for(const item of r.items)block.append(btn('+ '+item,()=>addEvidence(r,item,1)))}
  else if(r.target.trim()){
   const amount=input(r.quantity,()=>{},{type:'number',min:1,max:1_000_000_000});
   block.append(add(node('div',undefined,'builder-actions'),label('Test quantity',amount),btn('Add test evidence',()=>addEvidence(r,r.type==='category'?'Simulated '+r.target+' drop':r.target,Math.max(1,Math.min(1_000_000_000,Number(amount.value)||1))),'primary')));
  }
  p.append(block)
 });
 p.append(btn('Reset simulated scores',()=>{state.ledger=[];render()}));return p;
}
function applyCatalogue(payload){
 if(payload){state.catalogue=createCatalogue(payload);state.catalogueStatus='ready'}
 if(currentRoot())refreshPickers();
}
function loadCatalogue(){
 if(state.cataloguePending)return state.cataloguePending;
 const cached=snapshotClient.peek('bingo/items');if(cached?.data)applyCatalogue(cached.data);
 if(state.catalogueStatus!=='ready'){state.catalogueStatus='loading';refreshPickers()}
 state.cataloguePending=snapshotClient.read('bingo/items').then(res=>applyCatalogue(res.data)).catch(()=>{if(state.catalogueStatus!=='ready')state.catalogueStatus='error';if(currentRoot())refreshPickers()}).finally(()=>{state.cataloguePending=null});
 return state.cataloguePending;
}
function render(){
 if(!currentRoot())return;
 const d=draft(),root=state.root;state.pickers=[];
 const header=section('Event designer','Local draft workspace · publishing and Discord integration are not enabled.');
 const selector=select(state.drafts.map(d=>[d.id,d.title||'Untitled Bingo']),d.id,switchDraft);selector.classList.add('builder-draft-select');
 const clone=btn('Copy archived board',()=>archiveClone(clone));
 const remove=btn('Remove draft',()=>{if(!confirm('Remove this local draft? Export a backup first if needed.'))return;state.drafts=state.drafts.filter(v=>v.id!==d.id);if(!state.drafts.length)state.drafts=[newDraft()];switchDraft(state.drafts[0].id)});
 const draftTools=add(node('div',undefined,'builder-actions'),label('Select draft',selector),btn('+ New draft',()=>addDraft(newDraft()),'primary'),btn('Duplicate',()=>addDraft(copyDraft(d))),clone,btn('Import / export',transfer),remove);
 header.append(draftTools,add(node('div',undefined,'builder-state'),node('span',state.storageOK?'Saved on this browser':'Not saved — export a copy','builder-saved'),node('span',state.notice,'builder-notice')),node('p','','builder-validation'));
 root.replaceChildren(header,metadata(d),add(node('div',undefined,'builder-workspace'),board(d),state.preview?simulator(d):editor(d)));
 updatePreview();
}
export function showEventBuilder(container){
 restore();
 if(state.root?.parentElement===container&&state.root.isConnected){updatePreview();void loadCatalogue();return}
 state.root=node('div',undefined,'builder-stack');container.replaceChildren(state.root);save();render();
 void loadCatalogue();
}
