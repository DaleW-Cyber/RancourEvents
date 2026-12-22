// A presentation-only first-visit gate. The marker never grants access.
(() => {
  const marker='rancour-welcome-seen-v1';
  const url=new URL(window.location.href);
  if(url.pathname!=='/hub'&&url.pathname!=='/hub/')return;
  // The public guest link also works if sessionStorage is unavailable.
  if(url.searchParams.get('welcome')==='done'){
    try{sessionStorage.setItem(marker,'1')}catch{}
    url.searchParams.delete('welcome');
    try{history.replaceState(history.state,'',url.pathname+url.search+url.hash)}catch{}
    return;
  }
  try{
    if(sessionStorage.getItem(marker)==='1')return;
    // Check that the store is writable so a blocked store cannot create a loop.
    const probe=marker+'-probe';
    sessionStorage.setItem(probe,'1');
    sessionStorage.removeItem(probe);
  }catch{return}
  const path=url.hash.slice(1);
  const next=/^(?:home|members|pvm|events|bingo(?:\/(?:stats|items|pets|builder|board(?:\/team-\d+)?))?)$/.test(path)?path:'home';
  window.location.replace('/hub/welcome?next='+encodeURIComponent(next));
})();
