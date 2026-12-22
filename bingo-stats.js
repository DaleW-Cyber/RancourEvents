// Google Visualization may infer and merge several rows as headers.
// Find ranked blocks by their actual rank sequence instead of fixed row offsets.
const value=v=>String(v??'').trim();
const specTeam=[
  ['Tiles Earned',0,['Place','Team','Tiles','% Complete']],
  ['Team EHB',5,['Place','Team','Hours']],
  ['Pet Drops',9,['Place','Team','# of Pets']],
  ['GP Made (Verified Drops)',13,['Place','Team','GP (m)']],
  ['Spoon Metric',17,['Place','Team','EHB/Tiles'],'Lower is better']
];
const specIndividual=[
  ['Drop Points Earned - Individual',0,['Place','Member','Drop points']],
  ['EHB - Individual',5,['Place','Member','EHB']],
  ['Pet Drops - Individual',9,['Place','Member','# of Pets']],
  ['GP Made (Verified Drops) - Individual',13,['Place','Member','GP (m)']]
];
const take=(row,start,width)=>Array.from({length:width},(_,i)=>value(row?.[start+i]));
const numericRank=v=>/^\d+$/.test(value(v));
const totalRow=row=>/^(grand total|top 10 total|average)$/i.test(value(row?.[1]));
function block(rows,[title,start,headers,note],occurrence,limit) {
  const sliced=rows.map(row=>take(row,start,headers.length));
  const starts=sliced.map((row,i)=>row[0]==='1'?i:-1).filter(i=>i>=0);
  const index=starts[occurrence];
  if(index===undefined)throw Error('Bingo statistics rank block missing: '+title);
  const records=[];
  let total=null;
  for (const row of sliced.slice(index,index+limit+2)){
    if(totalRow(row)){total=row;break}
    if(!numericRank(row[0])||Number(row[0])!==records.length+1)break;
    records.push(row);
    if(records.length>limit)throw Error('Unexpected ranking length');
  }
  if(records.length!==limit)throw Error('Incomplete ranking block: '+title);
  return {title,headers,rows:records,total,note:note||''};
}
export function parseBingoStats(rows,refreshedAt=new Date().toISOString()){
  return {refreshedAt,teamCount:3,teamPanels:specTeam.map(s=>block(rows,s,0,3)),
    individualPanels:specIndividual.map(s=>block(rows,s,1,10))};
}
export function statsNeedRepair(raw){
  return raw?.teamPanels?.some(p=>numericRank(p?.headers?.[0]))||raw?.individualPanels?.some(p=>numericRank(p?.title)||numericRank(p?.headers?.[0]));
}
// If the sheet is temporarily unavailable, preserve actual available rows without
// falsely presenting incomplete rankings as complete or misusing ranks as labels.
export function repairPartialStats(raw){
  const repair=(p,s,individual)=>{
    const [title,,headers,note]=s;
    const rows=[...(numericRank(p?.headers?.[0])?[p.headers]:[]),...(Array.isArray(p?.rows)?p.rows:[])];
    const total=rows.find(totalRow)||(totalRow(p?.total)?p.total:null);
    const ranked=rows.filter(r=>numericRank(r?.[0]));
    return {title,headers,rows:ranked,total,note:[note,individual&&ranked[0]?.[0]!=='1'?'Source omitted top positions; showing available ranks only.':''].filter(Boolean).join(' · ')};
  };
  return {...raw,teamPanels:specTeam.map((s,i)=>repair(raw.teamPanels?.[i],s,false)),individualPanels:specIndividual.map((s,i)=>repair(raw.individualPanels?.[i],s,true))};
}
export async function reloadBingoStats(raw,fetchImpl=fetch){
  if(!statsNeedRepair(raw))return raw;
  // Only trust the spreadsheet identifier from the existing public event API,
  // never a caller-supplied URL or arbitrary upstream origin.
  const id=value(raw.sheetUrl).match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]+)\/edit(?:[?#].*)?$/)?.[1];
  if(!id)return repairPartialStats(raw);
  try {
    const {parse}=await import('csv-parse/sync');
    const params=new URLSearchParams({tqx:'out:csv',sheet:'Bingo Stats',range:'B2:U23',headers:'0'});
    const res=await fetchImpl('https://docs.google.com/spreadsheets/d/'+id+'/gviz/tq?'+params,{signal:AbortSignal.timeout(25_000),redirect:'follow',headers:{'User-Agent':'RancourEvents/1.0'}});
    if(!res.ok)throw Error('Google Sheets response '+res.status);
    const csv=await res.text();
    if(csv.trim().startsWith('<')||csv.includes('accounts.google.com'))throw Error('Google Sheets not readable');
    return parseBingoStats(parse(csv,{relax_column_count:true,skip_empty_lines:false}));
  }catch(error){
    console.warn('Hub bingo stats using partial rankings:',error.message);
    return repairPartialStats(raw);
  }
}
