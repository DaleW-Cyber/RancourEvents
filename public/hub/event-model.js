// Versioned, portable event configuration. No scores or trusted permissions
// are imported from browsers. This module also works in Node for a future API.
export const VERSION=1, MIN_SIZE=2, MAX_SIZE=10, MAX_RULES=24;
export const RULE_TYPES={drop:'Specific item drop',category:'Any drop from content',set:'Complete a set',kc:'Kill count',points:'Drop points',manual:'Staff verification'};
const text=(x,max=200)=>typeof x==='string'?x.trim().slice(0,max):'';
const integer=(v,min,max,fallback)=>Number.isSafeInteger(v)&&v>=min&&v<=max?v:fallback;
const requiredInt=(v,min,max,label)=>{const n=integer(v,min,max,null);if(n===null)throw Error('Invalid '+label);return n};
const key=v=>text(v).toLowerCase().replace(/\s+/g,' ');
export const id=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
export function newRule(type='drop'){return {type,target:'',quantity:1,items:[]}}
export function newTile(){return {id:id(),title:'',content:'',difficulty:'Normal',notes:'',points:1,mode:'all',rules:[newRule()]}}
export function newDraft({rows=5,cols=5,title='Untitled Bingo'}={}){
 return {version:VERSION,id:id(),title,rows,cols,start:'',end:'',minTeam:2,maxTeam:2,buyIn:0,buyInProof:true,scoring:'points',lineBonus:0,rulesText:'',tiles:Array.from({length:rows*cols},newTile)};
}
function normaliseRule(r){
 if(!r||!Object.hasOwn(RULE_TYPES,r.type))throw Error('Unknown rule type');
 return {type:r.type,target:text(r.target),quantity:requiredInt(r.quantity,1,1_000_000_000,'requirement quantity'),items:[...new Set((Array.isArray(r.items)?r.items:[]).map(x=>text(x)).filter(Boolean))].slice(0,50)};
}
function normaliseTile(t){
 if(!t||!Array.isArray(t.rules)||t.rules.length<1||t.rules.length>MAX_RULES)throw Error('Each tile must have 1–24 requirements');
 return {id:validId(t.id)?t.id:id(),title:text(t.title,100),content:text(t.content,100),difficulty:['Easy','Normal','Hard','Elite','RNG'].includes(t.difficulty)?t.difficulty:'Normal',
   notes:text(t.notes,1000),points:requiredInt(t.points,0,100000,'tile points'),mode:t.mode==='any'?'any':'all',rules:t.rules.map(normaliseRule)};
}
export function normaliseDraft(d){
 if(!d||d.version!==VERSION)throw Error('Unsupported event template version');
 const rows=integer(d.rows,MIN_SIZE,MAX_SIZE,null),cols=integer(d.cols,MIN_SIZE,MAX_SIZE,null);
 if(!rows||!cols||!Array.isArray(d.tiles)||d.tiles.length!==rows*cols)throw Error('Board dimensions do not match its tiles (2–10 rows and columns)');
 const tiles=d.tiles.map(normaliseTile);
 if(new Set(tiles.map(t=>t.id)).size!==tiles.length)throw Error('Duplicate tile IDs');
 return {version:VERSION,id:validId(d.id)?d.id:id(),title:text(d.title,100),rows,cols,
  start:text(d.start,25),end:text(d.end,25),minTeam:requiredInt(d.minTeam,1,100,'minimum team size'),maxTeam:requiredInt(d.maxTeam,1,100,'maximum team size'),buyIn:requiredInt(d.buyIn,0,Number.MAX_SAFE_INTEGER,'buy-in'),
  buyInProof:!!d.buyInProof,scoring:d.scoring==='tiles'?'tiles':'points',lineBonus:requiredInt(d.lineBonus,0,100000,'line bonus'),rulesText:text(d.rulesText,5000),tiles};
}
export function copyDraft(d){const copy=normaliseDraft(d);return {...copy,id:id(),title:(copy.title+' (copy)').slice(0,100),tiles:copy.tiles.map(t=>({...t,id:id()}))}}
export function configured(t){return !!(t.title||t.content||t.notes||t.rules.some(r=>r.target||r.items.length))}
export function clippedTiles(d,rows,cols){return d.tiles.filter((t,i)=>configured(t)&&(Math.floor(i/d.cols)>=rows||i%d.cols>=cols))}
export function resizeDraft(d,rows,cols){
 if(integer(rows,MIN_SIZE,MAX_SIZE,null)===null||integer(cols,MIN_SIZE,MAX_SIZE,null)===null)throw Error('Choose 2–10 rows and columns');
 return {...d,rows,cols,tiles:Array.from({length:rows*cols},(_,i)=>{
  const row=Math.floor(i/cols),col=i%cols;
  return row<d.rows&&col<d.cols?d.tiles[row*d.cols+col]:newTile()
 })};
}
export function swapTiles(d,from,to){
 if(![from,to].every(n=>Number.isInteger(n)&&n>=0&&n<d.tiles.length))throw Error('Invalid tile position');
 const tiles=d.tiles.slice();[tiles[from],tiles[to]]=[tiles[to],tiles[from]];return {...d,tiles};
}
export function duplicateTile(tile){return {...normaliseTile(tile),id:id()}}
const goodDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function tileIssues(t){
 const issues=[];
 if(!t.title.trim())issues.push('Tile name required');
 if(!t.rules.length)issues.push('Add a requirement');
 t.rules.forEach((r,i)=>{
  if(r.type==='set'?r.items.length===0:!r.target.trim())issues.push('Requirement '+(i+1)+' needs '+(r.type==='set'?'at least one item':'a target'));
 });
 return issues;
}
export function readiness(d){
 const issues=[];
 if(!d.title.trim())issues.push('Event name is required.');
 if(!goodDate(d.start)||!goodDate(d.end)||d.end<d.start)issues.push('Set valid start and end dates.');
 if(d.minTeam>d.maxTeam)issues.push('Maximum team size must be at least the minimum.');
 d.tiles.forEach((t,i)=>tileIssues(t).forEach(issue=>issues.push('Tile '+(i+1)+': '+issue+'.')));
 return issues;
}
// Approved evidence with a stable ID is required. Event/team/tile scope is
// explicitly isolated; duplicate submissions never add progress twice.
export function approvedEvidence(entries,scope){
 const seen=new Set(),out=[];
 for(const e of Array.isArray(entries)?entries:[]){
  if(!e||e.verified!==true||!validId(e.id)||seen.has(e.id)||!Object.hasOwn(RULE_TYPES,e.type)||!Number.isFinite(e.amount)||e.amount<=0||e.amount>1e12)continue;
  if(e.eventId!==scope.eventId||e.teamId!==scope.teamId||e.tileId!==scope.tileId)continue;
  seen.add(e.id);out.push(e);
 }
 return out;
}
const fraction=(count,target)=>Math.max(0,Math.min(1,count/target));
export function evaluateTile(t,entries,scope){
 const ledger=approvedEvidence(entries,{...scope,tileId:t.id});
 const requirements=t.rules.map(r=>{
  if(r.type==='set'){
   const items=[...new Set(r.items.map(key).filter(Boolean))];
   const found=new Set(ledger.filter(e=>e.type==='drop').map(e=>key(e.target)));
   const count=items.filter(item=>found.has(item)).length;
   return {count,target:items.length,progress:items.length?fraction(count,items.length):0};
  }
  const matching=ledger.filter(e=>r.type==='category'?(e.type==='drop'&&!!key(r.target)&&key(e.content)===key(r.target)):(e.type===r.type&&!!key(r.target)&&key(e.target)===key(r.target)));
  const count=matching.reduce((sum,e)=>sum+e.amount,0);
  return {count,target:r.quantity,progress:fraction(count,r.quantity)};
 });
 const progress=tileIssues(t).length||!requirements.length?0:t.mode==='any'?Math.max(...requirements.map(r=>r.progress)):requirements.reduce((n,r)=>n+r.progress,0)/requirements.length;
 return {progress,complete:progress===1,requirements};
}
export function scoreBoard(d,entries,teamId){
 const claimedIds=new Set(),tileIds=new Set(d.tiles.map(t=>t.id));
 const unique=(Array.isArray(entries)?entries:[]).filter(e=>{
  if(!e||e.eventId!==d.id||e.teamId!==teamId||!tileIds.has(e.tileId)||e.verified!==true||!validId(e.id)||claimedIds.has(e.id)||!Number.isFinite(e.amount)||e.amount<=0||e.amount>1e12||!Object.hasOwn(RULE_TYPES,e.type))return false;
  claimedIds.add(e.id);return true;
 });
 const tiles=d.tiles.map(tile=>evaluateTile(tile,unique,{eventId:d.id,teamId}));
 const complete=tiles.filter(t=>t.complete).length;
 const lines=[];
 for(let r=0;r<d.rows;r++)lines.push(Array.from({length:d.cols},(_,c)=>r*d.cols+c));
 for(let c=0;c<d.cols;c++)lines.push(Array.from({length:d.rows},(_,r)=>r*d.cols+c));
 // Diagonals are only true corner-to-corner lines on square boards.
 if(d.rows===d.cols){lines.push(Array.from({length:d.rows},(_,i)=>i*d.cols+i),Array.from({length:d.rows},(_,i)=>i*d.cols+d.cols-i-1))}
 const lineCount=lines.filter(line=>line.every(i=>tiles[i].complete)).length;
 const base=d.scoring==='tiles'?complete:tiles.reduce((p,t,i)=>p+(t.complete?d.tiles[i].points:0),0);
 return {tiles,complete,lines:lineCount,score:base+lineCount*d.lineBonus};
}
export function describeRule(r){
 if(r.type==='set')return r.items.length?'Collect each: '+r.items.join(', '):'Choose set items';
 return r.target?(r.type==='manual'?'Verify ':r.quantity+' × ')+r.target:'Choose '+RULE_TYPES[r.type].toLowerCase()+' target';
}
// Archive clone intentionally imports descriptions, not historic evidence or
// inferred rules. Organisers must confirm old prose rules before publishing.
export function draftFromArchive(event){
 const source=event?.teams?.find(t=>Array.isArray(t.tiles)&&t.tiles.length)?.tiles;
 if(!source?.length)throw Error('No archived board available');
 const tiles=source.slice().sort((a,b)=>a.id-b.id);
 const maxId=Math.max(...tiles.map(t=>t.id));
 const side=Math.sqrt(maxId);
 if(!Number.isInteger(side)||side<MIN_SIZE||side>MAX_SIZE)throw Error('Archive board dimensions require manual setup');
 const d=newDraft({rows:side,cols:side,title:text(event.workbookTitle||event.title,85)+' (template)'});
 const difficulties={E:'Easy',M:'Normal',H:'Hard',RNG:'RNG'};
 for(const t of tiles){
  if(!Number.isInteger(t.id)||t.id<1||t.id>d.tiles.length)continue;
  const slot=d.tiles[t.id-1];Object.assign(slot,{title:text(t.title,100),content:text(t.content,100),difficulty:difficulties[t.difficulty]||'Normal',notes:[text(t.rule,500),...(t.requirements?.rows||[]).filter(r=>r.kind!=='subtotal'&&r.kind!=='total').map(r=>text(r.item,100)+(r.value1?' × '+r.value1:''))].filter(Boolean).join('\n').slice(0,1000),rules:[{...newRule('manual'),target:''}]});
 }
 return normaliseDraft(d);
}
