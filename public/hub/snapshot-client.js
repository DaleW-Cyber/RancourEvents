// Browser-side cache and coalescing: a server snapshot is already local to
// Railway, and a previously visited view can render immediately on return.
export function createSnapshotClient({fetcher=fetch,now=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),freshFor=30_000}={}){
  const cache=new Map(),pending=new Map();
  const peek=path=>cache.get(path)?.payload;
  async function fetchUntilReady(path){
    const deadline=now()+100_000;
    for(;;){
      const res=await fetcher('/api/hub/'+path,{cache:'no-cache',signal:AbortSignal.timeout(12_000)});
      const payload=await res.json();
      if(res.status===202&&payload.warming){
        if(now()>=deadline)throw Error('Snapshot still preparing');
        await wait(Math.min(10,Math.max(2,Number(payload.retryAfter)||3))*1000);
        continue;
      }
      if(!res.ok||payload.data==null)throw Error('Source temporarily unavailable');
      cache.set(path,{payload,at:now()});
      return payload;
    }
  }
  function read(path,{force=false}={}){
    const previous=cache.get(path);
    if(!force&&previous&&now()-previous.at<freshFor)return Promise.resolve(previous.payload);
    if(pending.has(path))return pending.get(path);
    const task=fetchUntilReady(path).finally(()=>pending.delete(path));
    pending.set(path,task);return task;
  }
  return {peek,read};
}
export const snapshotClient=createSnapshotClient();
