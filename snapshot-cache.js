import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export const MINUTE=60_000;
export const SNAPSHOT_INTERVALS={members:5*MINUTE,achievements:2*MINUTE,competitions:5*MINUTE,events:5*MINUTE,leaderboard:5*MINUTE,event:5*MINUTE,stats:5*MINUTE,items:30*MINUTE};

// Only projected public data is persisted, outside the web root. A configured
// volume survives replacements; the default is an ephemeral local cache.
export function snapshotStore(namespace,dir=process.env.HUB_SNAPSHOT_DIR||
  (process.env.RAILWAY_VOLUME_MOUNT_PATH?join(process.env.RAILWAY_VOLUME_MOUNT_PATH,'rancour-snapshots'):join(tmpdir(),'rancour-snapshots'))){
  const path=key=>join(dir,namespace+'-'+key+'.json');
  return {
    async read(key){
      try{
        const row=JSON.parse(await readFile(path(key),'utf8'));
        return row?.version===1&&Number.isFinite(row.at)&&row.at>=0&&row.data!=null?row:null;
      }catch{return null}
    },
    async write(key,{at,data}){
      await mkdir(dir,{recursive:true,mode:0o700});
      const dest=path(key),temp=dest+'.'+randomUUID()+'.tmp';
      try{await writeFile(temp,JSON.stringify({version:1,at,data}),{mode:0o600});await rename(temp,dest)}
      finally{await unlink(temp).catch(()=>{})}
    }
  };
}

// A fixed, allowlisted set of jobs. Reads return a snapshot immediately, even
// while a slow source call is in flight. Only a successful result replaces it.
export function createSnapshotCache(jobs,{now=Date.now,store=null,log=console.warn,setTimer=setTimeout,clearTimer=clearTimeout}={}){
  const entries=new Map(Object.entries(jobs).map(([key,job])=>[key,{job,entry:null,pending:null,timer:null,nextAt:0,failures:0}]));
  let running=false;
  const get=key=>{if(!entries.has(key))throw Error('Unknown snapshot');return entries.get(key)};
  const restored=store?Promise.all([...entries].map(async([key,s])=>{
    try{
      const saved=await store.read(key);
      if(saved&&saved.at<=now()&&(!s.job.validate||s.job.validate(saved.data))){
        s.entry={at:saved.at,data:saved.data};s.nextAt=saved.at+s.job.interval;
      }
    }catch(error){log('Snapshot restore failed:',key,error.message)}
  })):Promise.resolve();
  function envelope(s){
    const age=s.entry?now()-s.entry.at:Infinity;
    const available=!!s.entry&&age< (s.job.maxStale??Infinity);
    return available?{data:s.entry.data,updatedAt:new Date(s.entry.at).toISOString(),stale:age>=s.job.interval||s.failures>0,refreshing:!!s.pending, warming:false}
      :{data:null,updatedAt:null,stale:false,refreshing:!!s.pending,warming:true,retryAfter:Math.max(2,Math.min(10,Math.ceil((s.nextAt-now())/1000)||3))};
  }
  function schedule(key,delay){
    const s=get(key);if(s.timer!==null)clearTimer(s.timer);
    if(!running)return;
    s.timer=setTimer(()=>{s.timer=null;void refresh(key)},Math.max(5,delay));
    s.timer?.unref?.();
  }
  function refresh(key){
    const s=get(key);
    if(s.pending)return s.pending;
    const promise=(async()=>{
      await restored;
      if(now()<s.nextAt)return;
      const started=now();
      try{
        const data=await s.job.load();
        if(data==null||(s.job.validate&&!s.job.validate(data)))throw Error('Invalid snapshot');
        s.entry={data,at:now()};s.failures=0;s.nextAt=Math.max(started+s.job.interval,now()+1000);
        if(store)try{await store.write(key,s.entry)}catch(error){log('Snapshot persistence failed:',key,error.message)}
      }catch(error){
        s.failures++;
        const backoff=Math.min(s.job.interval,30_000*2**Math.min(s.failures-1,5));
        s.nextAt=now()+Math.max(backoff,Number.isFinite(error?.retryAfter)?error.retryAfter:0);
        log('Snapshot refresh failed:',key,error.message);
      }
    })();
    s.pending=promise.finally(()=>{
      s.pending=null;
      schedule(key,s.nextAt-now());
    }).then(()=>envelope(s));
    return s.pending;
  }
  function read(key){
    const s=get(key);
    if(!s.pending&&now()>=s.nextAt)void refresh(key);
    return envelope(s);
  }
  function start(){
    if(running)return;
    running=true;
    void restored.then(()=>{
      for(const [key,s] of entries)if(!s.pending)schedule(key,Math.max(s.nextAt-now(),s.job.initialDelay||0));
    });
  }
  function stop(){running=false;for(const s of entries.values())if(s.timer!==null){clearTimer(s.timer);s.timer=null}}
  return {read,refresh,start,stop};
}

// Requests are spaced and budgeted even if several cold snapshot jobs start
// together. A 429 from any WOM endpoint pauses all WOM requests.
export function createWomGate({key=false,now=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
  const day=24*60*MINUTE,hour=60*MINUTE,gap=key?1000:3500,dayLimit=key?18_000:2800,hourLimit=key?Infinity:450;
  let tail=Promise.resolve(),starts=[],next=0,blocked=0;
  const limited=ms=>Object.assign(Error('Wise Old Man request budget paused'),{retryAfter:Math.max(ms,1000)});
  function acquire(){
    const permit=tail.then(async()=>{
      let t=now();
      if(blocked>t)throw limited(blocked-t);
      if(next>t){await wait(next-t);t=now()}
      if(blocked>t)throw limited(blocked-t);
      starts=starts.filter(s=>t-s<day);
      if(starts.length>=dayLimit)throw limited(starts[0]+day-t);
      const recent=starts.filter(s=>t-s<hour);
      if(recent.length>=hourLimit)throw limited(recent[0]+hour-t);
      starts.push(t);next=t+gap;
    });
    tail=permit.catch(()=>{});return permit;
  }
  function backoff(ms){blocked=Math.max(blocked,now()+Math.max(60_000,ms||0))}
  return {acquire,backoff};
}

export function snapshotResponse(res,result){
  if(result.warming)return res.status(202).set('Cache-Control','no-store').set('Retry-After',String(result.retryAfter||3)).json(result);
  return res.set('Cache-Control',result.stale?'no-store':'public, max-age=15').json(result);
}
