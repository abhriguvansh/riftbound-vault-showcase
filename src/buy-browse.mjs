import {scanNorm,normalizedSet,normalizedNumber} from './match.mjs';
export const buyDomains=['Fury','Calm','Mind','Body','Chaos','Order','Colorless','Multicolor'];
const colorNames={Fury:'Red',Calm:'Green',Mind:'Blue',Body:'Orange',Chaos:'Purple',Order:'Yellow'};
export const buyDomainLabel=domain=>Object.hasOwn(colorNames,domain)?domain+' ('+colorNames[domain]+')':domain;
export const buyRarities=['Common','Uncommon','Rare','Epic','Showcase','Promo'];
const release=['OGN','OGS','SFD','UNL','VEN','RAD'];
const natural=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const rank=(items,value)=>{const i=items.indexOf(value);return i===-1?items.length:i};
export function makeBuyBrowse(catalog,findPrinting){
 const sets=catalog?.sets??{},data=catalog?.buyBrowse;
 const byPrinting=new Map(),aliases=new Map();
 if(data?.length===(catalog?.cards?.length??0)*3){
  catalog.cards.forEach((p,i)=>{
   const mask=parseInt(data.slice(i*3,i*3+2),16),rarity=buyRarities[Number(data[i*3+2])]??'';
   const domains=buyDomains.slice(0,7).filter((_,j)=>mask&(1<<j));
   const info={domains,rarity};
   byPrinting.set(p[7],info);
   for(const n of new Set([scanNorm(p[0]),scanNorm(p[1])])){
    const list=aliases.get(n)??[];list.push(info);aliases.set(n,list);
   }
  });
 }
 return row=>{
  const printing=findPrinting(row),entries=aliases.get(scanNorm(row.name))??[];
  const exact=byPrinting.get(printing?.[7]);
  const same=(f,blank)=>entries.length&&entries.every(e=>String(e[f])===String(entries[0][f]))?entries[0][f]:blank;
  const domains=exact?.domains??same('domains',[]),rarity=exact?.rarity??same('rarity','');
  const set=normalizedSet(printing?.[2]||row.set||'',sets);
  return {domains,color:domains.length>1?'Multicolor':domains[0]??'',rarity,
   set,setName:sets[set]??set,number:normalizedNumber(printing?.[3]||row.number||'')};
 };
}
export function buyBrowseMatches(info,{color,set,rarity}){
 return (!color||(color==='Multicolor'?info.color===color:info.domains.includes(color)))&&
  (!set||info.set===set)&&(!rarity||info.rarity===rarity);
}
export function compareBuyBrowse(a,b,sort){
 if(sort==='buy-color')return rank(buyDomains,a.color)-rank(buyDomains,b.color);
 if(sort==='buy-rarity')return rank(buyRarities,a.rarity)-rank(buyRarities,b.rarity);
 if(sort==='buy-set')return Number(!a.set)-Number(!b.set)||rank(release,a.set)-rank(release,b.set)||natural.compare(a.setName,b.setName)||
  Number(!a.number)-Number(!b.number)||natural.compare(a.number,b.number);
 return 0;
}
export function buyBrowseHeading(info,sort){
 if(sort==='buy-color')return info.color||'Unknown color';
 if(sort==='buy-rarity')return info.rarity||'Unknown rarity';
 if(sort==='buy-set')return info.setName||'Unknown set';
 return '';
}
