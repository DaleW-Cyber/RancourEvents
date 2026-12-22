import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {registerHubRoutes} from '../hub.js';
const gate=readFileSync(new URL('../public/hub/welcome-gate.js',import.meta.url),'utf8');
const welcome=readFileSync(new URL('../public/hub/welcome.js',import.meta.url),'utf8');
const marker='rancour-welcome-seen-v1';
function runGate(path,initial={},blocked=false){
 const values=new Map(Object.entries(initial)),redirects=[],replaces=[];
 let storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 if(blocked)storage={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
 vm.runInNewContext(gate,{URL,encodeURIComponent,window:{location:{href:'https://example.com'+path,replace:v=>redirects.push(v)}},sessionStorage:storage,history:{state:null,replaceState:(_s,_t,p)=>replaces.push(p)}});
 return {redirects,replaces,values};
}
test('first visit goes to cinematic welcome and preserves allowed bingo deep links',()=>{
 const r=runGate('/hub#bingo/board/team-3');
 assert.equal(r.redirects[0],'/hub/welcome?next=bingo%2Fboard%2Fteam-3');
 assert.equal(r.values.size,0);
 assert.equal(runGate('/hub').redirects[0],'/hub/welcome?next=home');
});
test('returning guest and blocked storage cannot create a redirect loop',()=>{
 assert.deepEqual(runGate('/hub#members',{[marker]:'1'}).redirects,[]);
 const r=runGate('/hub?welcome=done#bingo/stats');
 assert.deepEqual(r.redirects,[]);assert.equal(r.values.get(marker),'1');assert.equal(r.replaces[0],'/hub#bingo/stats');
 assert.deepEqual(runGate('/hub',{},true).redirects,[]);
 assert.deepEqual(runGate('/hub?welcome=done#home',{},true).redirects,[]);
});
test('invalid destinations cannot redirect externally or cause hub route injection',()=>{
 assert.equal(runGate('/hub#https://evil.example').redirects[0],'/hub/welcome?next=home');
 assert.equal(runGate('/hub#bingo/board/team-1/../../evil').redirects[0],'/hub/welcome?next=home');
 assert.deepEqual(runGate('/hub/welcome').redirects,[]);
});
function el(){
 const classes=new Set(),listeners=new Map();
 return {className:'',textContent:'',children:[],style:{setProperty(){}},classList:{toggle(k,v){v?classes.add(k):classes.delete(k)},add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)},append(e){this.children.push(e)},addEventListener(k,v){listeners.set(k,v)},trigger(k,e={}){listeners.get(k)?.(e)},querySelector(){return null}};
}
function runWelcome(search,reducedMotion=false,stored=null){
 const nodes=Object.fromEntries(['welcome','enter-hub','motion-toggle','motion-text','intro-embers'].map(k=>[k,el()]));
 const doc=el(),reduce=el(),session=new Map(),local=new Map(stored===null?[]:[['rancour-landing-motion',stored]]);
 doc.hidden=false;doc.getElementById=k=>nodes[k];doc.createElement=()=>el();reduce.matches=reducedMotion;
 vm.runInNewContext(welcome,{document:doc,location:{search},URLSearchParams,matchMedia:()=>reduce,localStorage:{getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v)},sessionStorage:{setItem:(k,v)=>session.set(k,v)}});
 return {nodes,reduce,session,local,doc};
}
test('cinematic can be paused; guest continues to a safe original tab',()=>{
 const a=runWelcome('?next=bingo%2Fitems');const n=a.nodes;
 assert.equal(n['enter-hub'].href,'/hub?welcome=done#bingo/items');assert.equal(n['intro-embers'].children.length,30);
 assert.ok(n.welcome.classList.contains('intro-playing'));n['motion-toggle'].trigger('click');
 assert.ok(!n.welcome.classList.contains('motion-on'));assert.ok(!n.welcome.classList.contains('intro-playing'));
 assert.equal(a.local.get('rancour-landing-motion'),'off');
 n['motion-toggle'].trigger('click');assert.ok(n.welcome.classList.contains('motion-on'));
 assert.ok(!n.welcome.classList.contains('intro-playing'));n['enter-hub'].trigger('click');assert.equal(a.session.get(marker),'1');
 assert.equal(runWelcome('?next=https%3A%2F%2Fevil.example').nodes['enter-hub'].href,'/hub?welcome=done#home');
});
test('system reduced motion and saved preferences prevent motion',()=>{
 const a=runWelcome('',true);
 assert.ok(a.nodes['motion-toggle'].hidden);assert.ok(!a.nodes.welcome.classList.contains('motion-on'));
 const b=runWelcome('',false,'off');assert.ok(!b.nodes.welcome.classList.contains('motion-on'));assert.equal(b.nodes['motion-text'].textContent,'Resume motion');
});
test('welcome route is additive; no fake authentication endpoint',()=>{
 const routes=new Map();registerHubRoutes({get:(p,h)=>routes.set(p,h)},{});assert.ok(routes.has('/hub/welcome'));assert.ok(routes.has('/hub'));assert.ok(!routes.has('/login'));assert.ok(!routes.has('/'));
 const html=readFileSync(new URL('../public/hub/welcome.html',import.meta.url),'utf8');
 assert.match(html,/class="discord-button" disabled/);assert.match(html,/Explore public hub/);
});
