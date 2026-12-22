// Presentation-only routing. A new request supersedes any unfinished transition;
// the actual route update is never delayed for an animation or network response.
export function routeFromHash(hash){
  const [tab,sub,team]=String(hash).replace(/^#/,'').split('/');
  const page=['home','members','pvm','events','bingo'].includes(tab)?tab:'home';
  if(page!=='bingo')return {page,key:page};
  const view=['board','stats','items','pets','builder'].includes(sub)?sub:'overview';
  return {page,key:view==='overview'?'bingo':'bingo/'+view+(view==='board'&&/^team-\d+$/.test(team||'')?'/'+team:'')};
}

export function createRouteTransitions({document:doc,enabled,target,commit}){
  let current=null,requested=null,version=0,native=null,entrance=null;
  const root=doc.documentElement;
  function cancelMotion(){
    try{native?.skipTransition()}catch{}
    try{entrance?.cancel()}catch{}
    entrance=null;
  }
  function go(route){
    if(requested===route.key)return;
    requested=route.key;
    const id=++version,previous=current;
    cancelMotion();
    native=null;delete root.dataset.routeTransition;
    if(previous?.key===route.key)return;
    const scope=previous?.page==='bingo'&&route.page==='bingo'?'bingo':'page';
    const animate=!!previous&&enabled()&&!doc.hidden;
    let applied=false;
    const apply=()=>{
      if(applied||version!==id)return false;
      applied=true;current=route;
      commit(route,previous);
      return true;
    };
    const fallback=()=>{
      if(!apply()||!animate||!enabled()||doc.hidden)return;
      const node=target(route,scope);
      if(typeof node?.animate==='function'){
        try{
          entrance=node.animate([
            {opacity:.58,transform:'translateY(9px)',filter:'brightness(.83)'},
            {opacity:1,transform:'translateY(0)',filter:'brightness(1)'}
          ],{duration:320,easing:'cubic-bezier(.2,.7,.2,1)'});
        }catch{}
      }
    };
    if(!animate||typeof doc.startViewTransition!=='function'){fallback();return}
    root.dataset.routeTransition=scope;
    try{
      const transition=doc.startViewTransition(apply);
      native=transition;
      // Skipped snapshots are expected (fast navigation, visibility, browser
      // resource limits). Always catch promise rejections and keep routing.
      transition.ready.catch(()=>{});
      transition.updateCallbackDone.catch(()=>{if(version===id&&!applied)fallback()});
      const settled=()=>{
        if(version===id){delete root.dataset.routeTransition;native=null}
      };
      transition.finished.then(settled,settled);
    }catch{
      delete root.dataset.routeTransition;
      native=null;
      fallback();
    }
  }
  return {go,cancelMotion};
}
