import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync(new URL('../public/hub/landing.js',import.meta.url),'utf8');
function element(){
 const classes=new Set(),style=new Map(),listeners=new Map();
 return {hidden:false,children:[],textContent:'',className:'',
  style:{setProperty:(k,v)=>style.set(k,v)},styles:style,
  classList:{toggle:(k,v)=>v?classes.add(k):classes.delete(k),add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)},
  append(e){this.children.push(e)},addEventListener:(k,f)=>listeners.set(k,f),trigger:(k,e={})=>listeners.get(k)?.(e),
  focus(opts){this.focused=opts},scrollIntoView(opts){this.scrolled=opts},
  getBoundingClientRect:()=>({left:0,top:0,width:100,height:100})
 };
}
function setup({reduced=false,stored=null}={}){
 const ids=['landing-hero','landing-embers','landing-motion','landing-scroll','home-overview'];
 const nodes=Object.fromEntries(ids.map(id=>[id,element()]));
 const label=element(),icon=element(),actions=element();
 nodes['landing-motion'].querySelector=s=>s==='.motion-icon'?icon:label;
 nodes['landing-hero'].querySelector=()=>actions;
 const doc=element();doc.hidden=false;doc.documentElement=element();doc.dispatchEvent=()=>{};doc.getElementById=id=>nodes[id];doc.createElement=()=>element();
 const reduce=element();reduce.matches=reduced;
 const fine=element();fine.matches=true;
 let observer;
 const ctx={document:doc,matchMedia:m=>m.includes('reduced')?reduce:fine,localStorage:{getItem:()=>stored,setItem(_k,v){stored=v}},IntersectionObserver:class{constructor(cb){observer=cb}observe(){}},window:{IntersectionObserver:1,addEventListener(){}},Event:class{constructor(name){this.type=name}},requestAnimationFrame:()=>1,cancelAnimationFrame(){}};
 vm.runInNewContext(script,ctx);
 return {hero:nodes['landing-hero'],embers:nodes['landing-embers'],motion:nodes['landing-motion'],scroll:nodes['landing-scroll'],overview:nodes['home-overview'],reduce,label,doc,see:value=>observer([{isIntersecting:value}]),pref:()=>stored,actions};
}
test('ambient animation, reveal and offscreen pausing',()=>{
 const a=setup();assert.equal(a.embers.children.length,18);
 assert.ok(a.hero.classList.contains('landing-offscreen'));
 a.see(true);assert.ok(a.hero.classList.contains('landing-enter'));
 assert.ok(a.hero.classList.contains('landing-motion-on'));
 a.hero.trigger('animationend',{animationName:'landing-reveal',target:a.actions});
 assert.ok(!a.hero.classList.contains('landing-enter'));
 a.see(false);assert.ok(a.hero.classList.contains('landing-offscreen'));
});
test('manual pause persists, resumes and keeps overview accessible',()=>{
 const a=setup();a.see(true);a.motion.trigger('click');
 assert.equal(a.pref(),'off');assert.equal(a.label.textContent,'Resume motion');
 assert.ok(!a.hero.classList.contains('landing-motion-on'));assert.ok(!a.hero.classList.contains('landing-enter'));
 a.scroll.trigger('click');assert.equal(a.overview.scrolled.behavior,'auto');assert.equal(a.overview.focused.preventScroll,true);
 a.motion.trigger('click');assert.equal(a.pref(),'on');assert.ok(a.hero.classList.contains('landing-motion-on'));
 a.scroll.trigger('click');assert.equal(a.overview.scrolled.behavior,'smooth');
});
test('reduced-motion settings never animate and hide the motion control',()=>{
 const a=setup({reduced:true});a.see(true);
 assert.ok(a.motion.hidden);assert.ok(!a.hero.classList.contains('landing-motion-on'));assert.ok(!a.hero.classList.contains('landing-enter'));
 a.scroll.trigger('click');assert.equal(a.overview.scrolled.behavior,'auto');
 a.reduce.matches=false;a.reduce.trigger('change');assert.ok(!a.motion.hidden);assert.ok(a.hero.classList.contains('landing-motion-on'));
});
test('a saved pause preference is honoured on loading',()=>{const a=setup({stored:'off'});a.see(true);assert.equal(a.label.textContent,'Resume motion');assert.ok(!a.hero.classList.contains('landing-motion-on'))});
