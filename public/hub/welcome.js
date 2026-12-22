// Isolated visual welcome: no API calls, no session credentials and no fake authentication.
const screen=document.getElementById('welcome');
const enter=document.getElementById('enter-hub');
const toggle=document.getElementById('motion-toggle');
const toggleText=document.getElementById('motion-text');
const embers=document.getElementById('intro-embers');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const motionKey='rancour-landing-motion';
const marker='rancour-welcome-seen-v1';
const params=new URLSearchParams(location.search);
const selected=params.get('next')||'home';
const next=/^(?:home|members|pvm|events|bingo(?:\/(?:stats|items|pets|board(?:\/team-\d+)?))?)$/.test(selected)?selected:'home';
enter.href='/hub?welcome=done#'+next;
enter.addEventListener('click',()=>{try{sessionStorage.setItem(marker,'1')}catch{}});
let allowed=true;
try{allowed=localStorage.getItem(motionKey)!=='off'}catch{}
let played=false;
for(let i=0;i<30;i++){
  const e=document.createElement('i');e.className='ember';
  e.style.setProperty('--x',((i*37+13)%100)+'%');
  e.style.setProperty('--size',(i%3+1)+'px');
  e.style.setProperty('--opacity',(.22+(i%6)*.1).toFixed(2));
  e.style.setProperty('--drift',((i*47)%240-120)+'px');
  e.style.setProperty('--duration',(9+(i*7)%13)+'s');
  e.style.setProperty('--delay',-(i*2.9%21).toFixed(1)+'s');
  embers.append(e);
}
function update(){
  const on=allowed&&!reduced.matches;
  screen.classList.toggle('motion-on',on);
  screen.classList.toggle('motion-background',document.hidden);
  if(on&&!played&&!document.hidden){screen.classList.add('intro-playing');played=true}
  if(!on)screen.classList.remove('intro-playing');
  toggle.hidden=reduced.matches;
  toggleText.textContent=on?'Pause motion':'Resume motion';
}
toggle.addEventListener('click',()=>{
  allowed=!allowed;
  try{localStorage.setItem(motionKey,allowed?'on':'off')}catch{}
  update();
});
screen.addEventListener('animationend',event=>{
  if(event.animationName==='rise-reveal'&&event.target===screen.querySelector('.welcome-actions')){
    // Finish the opening sequence without restarting the ambient camera.
    // The camera has its own continuous phase beginning after two seconds.
    screen.classList.add('intro-complete');
  }
});
reduced.addEventListener('change',update);
document.addEventListener('visibilitychange',update);
update();
