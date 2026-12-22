// Ambient motion is deliberately cosmetic, local and independently disabled.
const hero=document.getElementById('landing-hero');
const embers=document.getElementById('landing-embers');
const motion=document.getElementById('landing-motion');
const scroll=document.getElementById('landing-scroll');
const overview=document.getElementById('home-overview');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const fine=matchMedia('(pointer: fine) and (hover: hover)');
const preferenceKey='rancour-landing-motion';
let allow=true;
try{allow=localStorage.getItem(preferenceKey)!=='off'}catch{}
let entered=false,visible=false,frame=0,lastMotion;
let pointer={x:0,y:0};
const active=()=>allow&&!reduced.matches;
for(let i=0;i<18;i++){
  const e=document.createElement('i');e.className='landing-ember';
  e.style.setProperty('--x',((i*37+19)%100)+'%');
  e.style.setProperty('--size',(i%3+1)+'px');
  e.style.setProperty('--opacity',(0.28+(i%6)*.09).toFixed(2));
  e.style.setProperty('--drift',((i*41)%180-90)+'px');
  e.style.setProperty('--duration',(8+(i*7)%11)+'s');
  e.style.setProperty('--delay',-(i*3.1%17).toFixed(1)+'s');
  embers.append(e);
}
function resetPointer(){
  if(frame){cancelAnimationFrame(frame);frame=0}
  hero.style.setProperty('--scene-x','0px');
  hero.style.setProperty('--scene-y','0px');
}
function update(){
  const enabled=active();
  document.documentElement?.classList.toggle('motion-paused',!enabled);
  if(enabled!==lastMotion){lastMotion=enabled;document.dispatchEvent(new Event('rancour-motion-change'))}
  hero.classList.toggle('landing-motion-on',enabled);
  hero.classList.toggle('landing-offscreen',!visible||document.hidden);
  motion.hidden=reduced.matches;
  motion.querySelector('.motion-icon').textContent=enabled?'Ⅱ':'▶';
  motion.querySelector('.motion-label').textContent=enabled?'Pause motion':'Resume motion';
  if(!enabled){hero.classList.remove('landing-enter');resetPointer()}
  else if(visible&&!entered&&!document.hidden){hero.classList.add('landing-enter');entered=true}
}
motion.addEventListener('click',()=>{
  allow=!allow;
  try{localStorage.setItem(preferenceKey,allow?'on':'off')}catch{}
  update();
});
scroll.addEventListener('click',()=>{
  overview.focus({preventScroll:true});
  overview.scrollIntoView({behavior:active()?'smooth':'auto',block:'start'});
});
reduced.addEventListener('change',update);
document.addEventListener('visibilitychange',update);
window.addEventListener('storage',event=>{if(event.key===preferenceKey){allow=event.newValue!=='off';update()}});
if('IntersectionObserver' in window){
  new IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting;update();
  },{threshold:.08}).observe(hero);
}else{visible=true}
hero.addEventListener('pointermove',event=>{
  if(!active()||!visible||!fine.matches||event.pointerType==='touch')return;
  const r=hero.getBoundingClientRect();
  if(!r.width||!r.height)return;
  pointer={x:((event.clientX-r.left)/r.width-.5)*-12,y:((event.clientY-r.top)/r.height-.5)*-8};
  if(!frame)frame=requestAnimationFrame(()=>{
    frame=0;
    hero.style.setProperty('--scene-x',pointer.x.toFixed(1)+'px');
    hero.style.setProperty('--scene-y',pointer.y.toFixed(1)+'px');
  });
});
hero.addEventListener('pointerleave',resetPointer);
hero.addEventListener('animationend',event=>{
  if(event.animationName==='landing-reveal'&&event.target===hero.querySelector('.landing-actions'))hero.classList.remove('landing-enter');
});
update();
