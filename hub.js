import { readFile } from 'node:fs/promises';
import { createSnapshotCache, createWomGate, snapshotStore, snapshotResponse, SNAPSHOT_INTERVALS, MINUTE } from './snapshot-cache.js';

export const METRICS = {
  ehb: 'Efficient bossing hours', overall: 'Overall XP', ehp: 'Efficient hours played',
  chambers_of_xeric: 'Chambers of Xeric', chambers_of_xeric_challenge_mode: 'Chambers of Xeric (CM)',
  theatre_of_blood: 'Theatre of Blood', theatre_of_blood_hard_mode: 'Theatre of Blood (HM)',
  tombs_of_amascut: 'Tombs of Amascut', tombs_of_amascut_expert: 'Tombs of Amascut (Expert)',
  nex: 'Nex', nightmare: 'Nightmare', phosanis_nightmare: "Phosani’s Nightmare",
  yama: 'Yama', doom_of_mokhaiotl: 'Doom of Mokhaiotl', collections_logged: 'Collections logged',
  vardorvis: 'Vardorvis', duke_sucellus: 'Duke Sucellus', the_leviathan: 'The Leviathan',
  the_whisperer: 'The Whisperer', araxxor: 'Araxxor', sol_heredit: 'Sol Heredit',
  the_corrupted_gauntlet: 'Corrupted Gauntlet', general_graardor: 'General Graardor',
  kreearra: 'Kree’arra', kril_tsutsaroth: 'K’ril Tsutsaroth', commander_zilyana: 'Commander Zilyana',
  vorkath: 'Vorkath', zulrah: 'Zulrah', phantom_muspah: 'Phantom Muspah', corporeal_beast: 'Corporeal Beast'
};
const PERIODS = new Set(['day','week','month','year','all']);
const array = value => { if (!Array.isArray(value)) throw new Error('Unexpected data format'); return value; };
const num = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
const str = value => typeof value === 'string' ? value.slice(0,250) : '';
const player = value => ({
  id: num(value?.id), name: str(value?.displayName || value?.username), username: str(value?.username),
  type: str(value?.type), exp: num(value?.exp), ehb: num(value?.ehb), ehp: num(value?.ehp),
  lastChangedAt: str(value?.lastChangedAt), updatedAt: str(value?.updatedAt)
});
export function normaliseMembers(group) {
  return array(group?.memberships).filter(m => m?.player?.username).map(m => ({
    ...player(m.player), role: str(m.role), joined: str(m.clientSyncJoinedAt || m.createdAt)
  }));
}
export function normaliseLeaderboard(rows, period) {
  return array(rows).map(r => ({
    player: player(r.player),
    value: num(period === 'all' ? (r.data?.kills ?? r.data?.experience ?? r.data?.value ?? r.data?.score) : r.data?.gained)
  })).filter(r => r.player.name && r.value !== null && (period === 'all' || r.value > 0))
    .sort((a,b) => b.value-a.value);
}
export function normaliseEvents(rows) {
  return array(rows).filter(r => r.visibility === 'public' && r.name && Date.parse(r.endTime || r.startTime) > Date.now())
    .map(r => ({ name: str(r.name), start: str(r.startTime), end: str(r.endTime), signups: num(r.signupCount) }))
    .sort((a,b) => Date.parse(a.start)-Date.parse(b.start));
}
// Bulk endpoints produce all supported metrics for a period from one request.
// Store projected player info and values once, then select/sort locally.
export function normaliseBulkLeaderboard(rows,period) {
  return array(rows).filter(r=>r?.data!=null).map(r=>{
    const p=player(r.player),values={};
    if(period==='all'){
      const data=r.data?.data;
      if(!data||typeof data!=='object')throw Error('Unexpected bulk hiscores format');
      for(const metric of Object.keys(METRICS)){
        const stat=data.skills?.[metric]??data.bosses?.[metric]??data.activities?.[metric]??data.computed?.[metric];
        const value=num(stat?.kills??stat?.experience??stat?.value??stat?.score);
        if(value!==null)values[metric]=value;
      }
    }else{
      for(const delta of array(r.data)){
        if(!Object.hasOwn(METRICS,delta?.metric))continue;
        const value=num(delta.gained);
        if(value!==null&&value>0)values[delta.metric]=value;
      }
    }
    return {player:p,values};
  }).filter(r=>r.player.name);
}
export function selectLeaderboard(rows,metric){
  return rows.filter(r=>Object.hasOwn(r.values,metric))
    .map(r=>({player:r.player,value:r.values[metric]})).sort((a,b)=>b.value-a.value);
}
const validRows=Array.isArray;
export function createHubData({fetcher=fetch,groupId=process.env.WOM_GROUP_ID||'9180',
  pluginUrl=process.env.HUB_PLUGIN_API_URL||'https://rancourdiscordbot-production.up.railway.app',
  now=Date.now,ttl,store=null,gate=createWomGate({key:!!process.env.WOM_API_KEY}),log=console.warn}={}) {
  if(!/^\d+$/.test(String(groupId)))throw Error('WOM_GROUP_ID must be numeric');
  const base='https://api.wiseoldman.net/v2/groups/'+groupId;
  async function json(url,wom=false,timeout=25_000){
    const headers={Accept:'application/json','User-Agent':'RancourPvM-Hub/1.0'};
    if(wom){await gate.acquire();if(process.env.WOM_API_KEY)headers['x-api-key']=process.env.WOM_API_KEY}
    const response=await fetcher(url,{headers,signal:AbortSignal.timeout(timeout),redirect:'error'});
    if(!response.ok){
      const e=Error('Upstream unavailable: '+response.status);
      if(wom&&response.status===429){
        const header=response.headers?.get('retry-after');const seconds=Number(header);
        const ms=header&&Number.isFinite(seconds)?seconds*1000:Math.max(0,Date.parse(header)-now())||60_000;
        gate.backoff(ms);e.retryAfter=Math.max(60_000,ms);
      }
      throw e;
    }
    return response.json();
  }
  const job=(name,load,initialDelay=0,maxStale)=>({interval:ttl??SNAPSHOT_INTERVALS[name],load,initialDelay,maxStale,validate:validRows});
  const jobs={
    members:job('members',async()=>normaliseMembers(await json(base,true)),0),
    achievements:job('achievements',async()=>array(await json(base+'/achievements?limit=20',true))
      .map(a=>({name:str(a.name),metric:str(a.metric),measure:str(a.measure),date:str(a.createdAt),player:player(a.player)}))
      .filter(a=>a.player.name&&a.name),3500),
    competitions:job('competitions',async()=>array(await json(base+'/competitions?limit=50',true))
      .map(c=>({id:num(c.id),name:str(c.title),metric:str(c.metric),start:str(c.startsAt),end:str(c.endsAt),participants:num(c.participantCount)}))
      .filter(c=>c.id&&c.name).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)),7000),
    events:job('events',async()=>normaliseEvents(await json(pluginUrl.replace(/\/+$/,'')+'/plugin/events',false,15000)),0,30*MINUTE),
  };
  for(const [index,period] of ['week','day','month','year','all'].entries()){
    jobs['lb-'+period]=job('leaderboard',async()=>normaliseBulkLeaderboard(await json(
      base+(period==='all'?'/bulk-hiscores':'/bulk-gained?'+new URLSearchParams({period})),true,60_000),period),index*3500+1800);
  }
  const snapshots=createSnapshotCache(jobs,{now,store,log});
  return {
    members:()=>snapshots.read('members'),
    achievements:()=>snapshots.read('achievements'),
    competitions:()=>snapshots.read('competitions'),
    events:()=>snapshots.read('events'),
    leaderboard:(metric,period)=>{
      if(!Object.hasOwn(METRICS,metric)||!PERIODS.has(period))throw Error('Invalid metric or period');
      const result=snapshots.read('lb-'+period);
      return result.warming?result:{...result,data:selectLeaderboard(result.data,metric)};
    },
    start:snapshots.start,stop:snapshots.stop,refresh:snapshots.refresh
  };
}

export function registerHubRoutes(app, data) {
  if(!data){
    const group=process.env.WOM_GROUP_ID||'9180';
    if(!/^\d+$/.test(group))throw Error('WOM_GROUP_ID must be numeric');
    data=createHubData({groupId:group,store:snapshotStore('wom-v2-'+group)});
    if(process.env.HUB_PREVIEW_ONLY==='1'||process.env.HUB_SNAPSHOTS_ENABLED==='1')data.start();
  }
  app.get('/hub/welcome', async (_req,res,next) => {
    try { res.type('html').send(await readFile(new URL('./public/hub/welcome.html',import.meta.url),'utf8')); }
    catch(error) { next(error); }
  });
  app.get('/hub', async (_req,res,next) => {
    try { res.type('html').send(await readFile(new URL('./public/hub/index.html',import.meta.url),'utf8')); }
    catch(error) { next(error); }
  });
  const send = fn => async (req,res) => {
    try {
      const result = await fn(req);
      return snapshotResponse(res,result);
    } catch (error) {
      console.warn('Hub data request failed:', req.path, error.name, error.message);
      res.status(503).json({error:'Source temporarily unavailable. Please try again shortly.'});
    }
  };
  app.get('/api/hub/members',send(()=>data.members()));
  app.get('/api/hub/achievements',send(()=>data.achievements()));
  app.get('/api/hub/competitions',send(()=>data.competitions()));
  app.get('/api/hub/events',send(()=>data.events()));
  app.get('/api/hub/leaderboard',(req,res) => {
    const metric = req.query.metric || 'ehb', period = req.query.period || 'week';
    if (typeof metric !== 'string' || typeof period !== 'string' || !Object.hasOwn(METRICS,metric) || !PERIODS.has(period))
      return res.status(400).json({error:'Invalid leaderboard filters'});
    return send(()=>data.leaderboard(metric,period))(req,res);
  });
}

