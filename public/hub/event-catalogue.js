// Read the public event catalogue; matching is case-insensitive but the
// stored configuration keeps the original display value.
const clean=v=>typeof v==='string'?v.trim().slice(0,200):'';
const key=v=>clean(v).toLocaleLowerCase('en-GB').replace(/\s+/g,' ');
const usable=v=>!!v&&!/^(?:[-—]+|N\/A|ERROR|#(?:REF!|VALUE!|DIV\/0!|N\/A|NAME\?|NUM!|NULL!))$/i.test(v);
export function uniqueValues(values){
 const seen=new Set();return (Array.isArray(values)?values:[]).map(clean).filter(v=>{const k=key(v);if(!usable(v)||seen.has(k))return false;seen.add(k);return true}).sort((a,b)=>a.localeCompare(b,'en-GB'));
}
export function createCatalogue(data){
 const items=(Array.isArray(data?.items)?data.items:[]).map(r=>({item:clean(r?.item),content:clean(r?.content)})).filter(r=>usable(r.item));
 const pets=(Array.isArray(data?.pets)?data.pets:[]).map(p=>clean(p?.name)).filter(usable);
 const contents=uniqueValues(items.map(i=>i.content));
 const allItems=uniqueValues([...items.map(i=>i.item),...pets]);
 const byContent=new Map();
 for(const row of items){if(!usable(row.content))continue;const k=key(row.content);if(!byContent.has(k))byContent.set(k,[]);byContent.get(k).push(row.item)}
 for(const [k,rows] of byContent)byContent.set(k,uniqueValues(rows));
 return {contents,allItems,hasContent:content=>byContent.has(key(content)),itemsFor:(content,all=false)=>all||!byContent.has(key(content))?allItems:byContent.get(key(content))};
}
export function filterOptions(options,query,current=''){
 const all=uniqueValues(options),needle=key(query),currentValue=clean(current);
 const matches=all.filter(v=>!needle||key(v).includes(needle));
 // Never clear a draft's selected value just because its item is not in the
 // current source or search results. Preserve its exact spelling too.
 if(currentValue&&!matches.includes(currentValue))matches.unshift(currentValue);
 return {values:matches,total:all.length,matching:all.filter(v=>!needle||key(v).includes(needle)).length};
}
export function addSetItem(items,item){
 const value=clean(item);
 if(!usable(value)||items.length>=50||items.some(v=>key(v)===key(value)))return items;
 return [...items,value];
}
