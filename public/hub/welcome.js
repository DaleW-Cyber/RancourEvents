// The cinematic is purely presentational. It never authenticates or grants access.
const screen=document.getElementById('welcome');
const enter=document.getElementById('enter-hub');
const toggle=document.getElementById('motion-toggle');
const toggleText=document.getElementById('motion-text');
const skip=document.getElementById('skip-intro');
const replay=document.getElementById('replay-intro');
const actions=document.getElementById('welcome-actions');
const canvas=document.getElementById('intro-embers');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const motionKey='rancour-landing-motion';
const marker='rancour-welcome-seen-v1';
const selected=new URLSearchParams(location.search).get('next')||'home';
const next=/^(?:home|members|pvm|events|bingo(?:\/(?:stats|items|pets|builder|board(?:\/team-\d+)?))?)$/.test(selected)?selected:'home';
enter.href='/hub?welcome=done#'+next;
enter.addEventListener('click',()=>{try{sessionStorage.setItem(marker,'1')}catch{}});
let allowed=true;
try{allowed=localStorage.getItem(motionKey)!=='off'}catch{}
let playing=false, played=false, timer, began=0;
const duration=6800;
const motion=()=>allowed&&!reduced.matches;
function finish(focus=false){
  const wasPlaying=playing;
  clearTimeout(timer);playing=false;played=true;
  screen.classList.remove('intro-playing');
  actions.inert=false;
  skip.hidden=true;
  replay.hidden=!motion();
  if(wasPlaying&&(focus||document.activeElement===skip))enter.focus({preventScroll:true});
}
function start(){
  if(!motion()||document.hidden)return;
  clearTimeout(timer);playing=true;played=true;began=performance.now();
  screen.classList.remove('intro-playing');
  // Restart the CSS timeline on replay, without reloading or touching session state.
  void screen.offsetWidth;
  screen.classList.add('intro-playing');
  actions.inert=true;
  skip.hidden=false;replay.hidden=true;
  timer=setTimeout(()=>finish(),duration+100);
}
toggle.addEventListener('click',()=>{
  allowed=!allowed;
  try{localStorage.setItem(motionKey,allowed?'on':'off')}catch{}
  update();
});
skip.addEventListener('click',()=>finish(true));
replay.addEventListener('click',()=>{start();skip.focus({preventScroll:true})});
screen.addEventListener('animationend',event=>{
  if(playing&&event.animationName==='actions-arrive'&&event.target===actions)finish();
});
function update(){
  const on=motion();
  screen.classList.toggle('motion-on',on);
  document.documentElement?.classList.toggle('motion-paused',!on);
  screen.classList.toggle('motion-background',document.hidden);
  if(!on||document.hidden)finish();
  else if(!played)start();
  toggle.hidden=reduced.matches;
  replay.hidden=!on||playing;
  toggleText.textContent=on?'Pause motion':'Resume motion';
  syncParticles();
}
reduced.addEventListener('change',update);
document.addEventListener('visibilitychange',update);

// A small real-time perspective field: distant sparks and close, defocused ash
// pass the camera while it slows into the fortress. No video/network dependency.
const ctx=canvas.getContext?.('2d',{alpha:true});
let frame=0,last=0,w=1,h=1,dpr=1,particles=[],sprites=[];
function sprite(rgb,soft){
  const c=document.createElement('canvas');c.width=c.height=64;
  const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba('+rgb+',1)');
  g.addColorStop(soft ? .22 : .12,'rgba('+rgb+','+(soft ? .38 : .8)+')');
  g.addColorStop(soft ? .7 : .4,'rgba('+rgb+',.12)');
  g.addColorStop(1,'rgba('+rgb+',0)');
  x.fillStyle=g;x.fillRect(0,0,64,64);return c;
}
function spawn(p={},initial=false){
  p.x=(Math.random()-.5)*2.6;
  p.y=(Math.random()-.48)*1.85;
  p.z=initial ? .36+Math.random()*2.8 : 2.9;
  p.size=.5+Math.random()*1.8;
  p.heat=Math.random();
  p.drift=(Math.random()-.3)*.13;
  p.phase=Math.random()*Math.PI*2;
  return p;
}
function resize(){
  if(!ctx)return;
  const rect=screen.getBoundingClientRect();
  w=Math.max(1,rect.width);h=Math.max(1,rect.height);
  dpr=Math.min(window.devicePixelRatio||1,1.5);
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  particles=Array.from({length:w<650?46:92},()=>spawn({},true));
}
function draw(now){
  frame=0;
  if(!motion()||document.hidden||!ctx)return;
  const elapsed=playing?Math.max(0,(now-began)/1000):8;
  const dt=last?Math.min(.045,(now-last)/1000):0;
  last=now;
  ctx.clearRect(0,0,w,h);
  const rush=playing?1.5*Math.exp(-elapsed*.72):0;
  const speed=.16+rush;
  const focal=Math.min(w,h)*.89,ox=w*.53,oy=h*.49;
  for(const p of particles){
    const oldZ=p.z;
    p.z-=speed*dt;
    p.x+=p.drift*dt;p.y-=.045*dt;
    if(p.z<.19||Math.abs(p.x)>2||Math.abs(p.y)>1.5){spawn(p);continue}
    const x=ox+p.x*focal/p.z,y=oy+p.y*focal/p.z;
    if(x<-70||x>w+70||y<-70||y>h+70)continue;
    const near=p.z<.55;
    const r=Math.min(38,p.size*(near?6:2.5)/p.z);
    const flicker=.72+.28*Math.sin(now*.003+p.phase);
    const alpha=Math.min(.77,(1-p.z/3.3)*.85)*flicker*(near ? .58 : 1);
    ctx.globalAlpha=alpha;
    if(!near&&rush>.25&&oldZ>p.z){
      const trailDepth=p.z+Math.min(.26,rush*.12);
      ctx.beginPath();ctx.moveTo(ox+p.x*focal/trailDepth,oy+p.y*focal/trailDepth);ctx.lineTo(x,y);
      ctx.strokeStyle=p.heat>.65?'#fbb579':'#b65543';
      ctx.lineWidth=Math.max(.6,r*.19);ctx.stroke();
    }
    ctx.drawImage(sprites[near?2:p.heat>.65?1:0],x-r,y-r,2*r,2*r);
  }
  ctx.globalAlpha=1;
  frame=requestAnimationFrame(draw);
}
function syncParticles(){
  if(!ctx)return;
  if(motion()&&!document.hidden){
    if(!sprites.length){sprites=[sprite('232,87,46',false),sprite('255,193,113',false),sprite('204,76,49',true)];resize()}
    if(!frame){last=0;frame=requestAnimationFrame(draw)}
  }else{
    if(frame)cancelAnimationFrame(frame);
    frame=0;last=0;ctx.clearRect(0,0,w,h);
  }
}
if(ctx)window.addEventListener('resize',resize,{passive:true});
update();
