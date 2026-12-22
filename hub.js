import { readFile } from 'node:fs/promises';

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
export function createHubData({ fetcher = fetch, groupId = process.env.WOM_GROUP_ID || '9180',
  pluginUrl = process.env.HUB_PLUGIN_API_URL || 'https://rancourdiscordbot-production.up.railway.app',
  now = Date.now, ttl = 300000 } = {}) {
  // Only known endpoints/metrics are accepted; never proxy arbitrary URLs or credentials.
  if (!/^\d+$/.test(String(groupId))) throw new Error('WOM_GROUP_ID must be numeric');
  const base = 'https://api.wiseoldman.net/v2/groups/' + groupId;
  const cache = new Map();
  const pending = new Map();
  const retryAfter = new Map();
  async function cached(key, load, maxAge = ttl) {
    const previous = cache.get(key);
    if (previous && now()-previous.at < maxAge) return { data: previous.data, updatedAt: new Date(previous.at).toISOString(), stale: false };
    if (pending.has(key)) return pending.get(key);
    if ((retryAfter.get(key) || 0) > now()) {
      if (previous) return {data:previous.data, updatedAt:new Date(previous.at).toISOString(), stale:true};
      throw new Error('Temporarily unavailable');
    }
    const task = (async () => {
      try {
        const data = await load();
        const at = now();
        cache.set(key, {data,at}); retryAfter.delete(key);
        return {data,updatedAt:new Date(at).toISOString(),stale:false};
      } catch (error) {
        retryAfter.set(key,now()+30000);
        if (previous) return {data:previous.data,updatedAt:new Date(previous.at).toISOString(),stale:true};
        throw error;
      } finally { pending.delete(key); }
    })();
    pending.set(key,task);
    return task;
  }
  async function json(url, wom = false, timeout = 10000) {
    const headers = {'Accept':'application/json','User-Agent':'RancourPvM-Hub/1.0'};
    if (wom && process.env.WOM_API_KEY) headers['x-api-key'] = process.env.WOM_API_KEY;
    const response = await fetcher(url,{headers,signal:AbortSignal.timeout(timeout),redirect:'error'});
    if (!response.ok) throw new Error('Upstream unavailable: '+response.status);
    return response.json();
  }
  return {
    members: () => cached('members',async () => normaliseMembers(await json(base,true))),
    achievements: () => cached('achievements',async () => array(await json(base+'/achievements?limit=20',true,25000))
      .map(a=>({name:str(a.name),metric:str(a.metric),measure:str(a.measure),date:str(a.createdAt),player:player(a.player)}))
      .filter(a=>a.player.name && a.name)),
    competitions: () => cached('competitions',async () => array(await json(base+'/competitions?limit=50',true,25000))
      .map(c=>({id:num(c.id),name:str(c.title),metric:str(c.metric),start:str(c.startsAt),end:str(c.endsAt),participants:num(c.participantCount)}))
      .filter(c=>c.id && c.name).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start))),
    events: () => cached('events',async()=>normaliseEvents(await json(pluginUrl.replace(/\/+$/,'')+'/plugin/events')),60000),
    leaderboard: (metric,period) => {
      if (!Object.hasOwn(METRICS,metric) || !PERIODS.has(period)) throw new Error('Invalid metric or period');
      const query = new URLSearchParams({metric,limit:'50'});
      if(period !== 'all') query.set('period',period);
      return cached('lb:'+metric+':'+period,async()=>normaliseLeaderboard(await json(base+(period==='all'?'/hiscores?':'/gained?')+query,true),period));
    }
  };
}

export function registerHubRoutes(app, data = createHubData()) {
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
      res.set('Cache-Control','public, max-age=30').json(result);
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

