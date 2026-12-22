import {reloadBingoStats} from './bingo-stats.js';
// Public, read-only bingo views for the clan hub. Never expose roster Discord IDs.
const ORIGIN = 'https://bingo.rancourpvm.com';
const TTL = 60_000;
const MAX_STALE = 15 * 60_000;
const list = (value, max=2000) => Array.isArray(value) ? value.slice(0,max) : [];
const str = value => typeof value === 'string' || typeof value === 'number' ? String(value).slice(0,2000) : '';
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const pick = (obj, fields) => Object.fromEntries(fields.map(key => [key,str(obj?.[key])]));
const cells = row => list(row,10).map(str);
const panels = value => list(value,15).map(p => ({
  ...pick(p,['title','note']), headers:cells(p?.headers), rows:list(p?.rows,300).map(cells),
  total: Array.isArray(p?.total) ? cells(p.total) : null
}));
export function projectBingo(kind, data) {
  if (!data || typeof data !== 'object') throw new Error('Invalid bingo response');
  const refreshedAt = str(data.refreshedAt);
  if (!Number.isFinite(Date.parse(refreshedAt))) throw new Error('Missing bingo refresh timestamp');
  const result = {refreshedAt};
  if (kind === 'event') {
    if (!Array.isArray(data.teams) || !Array.isArray(data.bounties)) throw new Error('Invalid bingo event');
    return {...result,...pick(data,['title','workbookTitle']),
      teams:list(data.teams,60).map(t=>({
        ...pick(t,['id','name','number']), score:number(t?.score),
        roster:list(t?.roster,100).map(r=>pick(r,['name','rank','dropPoints','ehbGained'])),
        tiles:list(t?.tiles,100).map(tile=>({
          ...pick(tile,['content','title','rule','type','difficulty']),id:number(tile?.id),progress:number(tile?.progress),
          requirements:tile?.requirements?{
            columns:cells(tile.requirements.columns),
            rows:list(tile.requirements.rows,150).map(r=>pick(r,['item','value1','value2','kind']))
          }:null
        })),
        drops:list(t?.drops,1000).map(d=>({...pick(d,['drop','member','tile']),tileId:number(d?.tileId),dropNumber:number(d?.dropNumber)}))
      })),
      bounties:list(data.bounties,60).map(b=>({...pick(b,['name','prize','unit']),leadingValue:number(b?.leadingValue),
        leaders:list(b?.leaders,100).map(l=>({...pick(l,['name','team']),value:number(l?.value)}))
      }))
    };
  }
  if (kind === 'stats') {
    if (!Array.isArray(data.teamPanels) || !Array.isArray(data.individualPanels)) throw new Error('Invalid bingo statistics');
    return {...result,teamCount:number(data.teamCount),teamPanels:panels(data.teamPanels),individualPanels:panels(data.individualPanels)};
  }
  if (kind === 'items') {
    if (!Array.isArray(data.items) || !Array.isArray(data.pets)) throw new Error('Invalid bingo catalogue');
    return {...result,items:list(data.items,1500).map(i=>({...pick(i,['content','tileName','item','dropPoints','price']),tile:number(i?.tile)})),
      pets:list(data.pets,1000).map(p=>pick(p,['category','name','dropRate','status']))};
  }
  throw new Error('Unknown bingo view');
}

export function createBingoReader({loaders, preview=false, fetchImpl=fetch, now=Date.now}={}) {
  const cache = new Map(), pending = new Map();
  return async function read(kind) {
    if (!['event','stats','items'].includes(kind)) throw new Error('Unknown bingo view');
    const cached=cache.get(kind);
    if (cached && now()-cached.at<TTL) return {data:cached.data,stale:false};
    if (pending.has(kind)) return pending.get(kind);
    const task=(async()=>{
      try {
        let raw;
        if (preview) {
          const res=await fetchImpl(ORIGIN+'/api/'+kind,{signal:AbortSignal.timeout(30_000),redirect:'error',headers:{accept:'application/json'}});
          if (!res.ok) throw new Error('Bingo source returned '+res.status);
          raw=await res.json();
        } else raw=await loaders[kind]();
        if(kind==='stats')raw=await reloadBingoStats(raw,fetchImpl);
        const data=projectBingo(kind,raw);
        cache.set(kind,{data,at:now()});
        return {data,stale:false};
      } catch (error) {
        if(cached && now()-cached.at<MAX_STALE) return {data:cached.data,stale:true};
        throw error;
      }
    })();
    pending.set(kind,task);
    try {return await task;} finally {pending.delete(kind);}
  };
}
export function registerBingoHubRoutes(app, options) {
  const read=createBingoReader(options);
  app.get('/api/hub/bingo/:kind',async(req,res)=>{
    const kind=req.params.kind;
    if (!['event','stats','items'].includes(kind)) return res.status(404).json({error:'Unknown bingo view'});
    try {
      const result=await read(kind);
      res.set('Cache-Control',result.stale?'no-store':'public, max-age=30');
      return res.json(result);
    } catch (error) {
      console.error('Hub bingo source unavailable:',kind,error.message);
      return res.status(503).json({error:'Bingo data is temporarily unavailable.'});
    }
  });
}
