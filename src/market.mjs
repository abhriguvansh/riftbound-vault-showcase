import {tokenPairArt} from './live-match.mjs';
import {isFoilFinish} from './model.mjs';
import {scanNorm,normalizedNumber,normalizedSet} from './match.mjs';
export const MARKET_URL='https://api.rifthunt.com/bulk/prices';
const toCents=x=>typeof x==='number'&&Number.isFinite(x)&&x>0&&x<1e6?Math.round(x*100)||null:null;
export function unpackMarket(source){
 if(source?.source!=='tcgplayer'||source.currency!=='USD'||!Array.isArray(source.prices)||source.prices.length<1||source.prices.length>10000)
   throw Error('Market feed not available.');
 let newest='';const prices=Object.create(null);
 for(const row of source.prices){
  const id=row?.printing_id;
  if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id)||Object.hasOwn(prices,id))continue;
  const value=[toCents(row.finishes?.normal?.market),toCents(row.finishes?.foil?.market)];
  if(value.every(x=>x===null))continue;
  const raw=row.updatedAt||source.fetched;
  const date=Date.parse(raw);
  if(!Number.isFinite(date))continue;
  const checked=new Date(date).toISOString();
  if(checked>newest)newest=checked;
  prices[id]=[...value,checked];
 }
 if(!newest)throw Error('Market feed contains no prices.');
 return {currency:'USD',source:'tcgplayer',updatedAt:newest,prices};
}
function finishLabel(f){
 const n=scanNorm(f);
 if(['standard','normal','regular','non foil','nonfoil'].includes(n))return 'standard';
 if(n==='holofoil'||n==='holo foil')return 'foil';
 return n;
}
export function marketLookup(catalog){
 const byName=new Map();
 for(const card of catalog?.cards??[]){
  for(const n of new Set([scanNorm(card[0]),scanNorm(card[1])])){
   const entries=byName.get(n)??[];
   entries.push(card);byName.set(n,entries);
  }
 }
 return row=>{
  const name=scanNorm(row.name), raw=String(row.number??'').trim(), m=raw.match(/^([A-Z][A-Z0-9]{1,4})[-\s]+(.+)$/i);
  const set=normalizedSet(row.set||m?.[1]||'',catalog?.sets??{});
  if(m&&row.set&&set!==normalizedSet(m[1],catalog?.sets??{}))return {printing:null,finish:null};
  const num=normalizedNumber(m?m[2]:raw), label=finishLabel(row.finish);
  const matchesFinish=c=>c[5].find(f=>finishLabel(f)===label);
  let entries=(byName.get(name)??[]).filter(c=>(!set||c[2]===set)&&(!num||normalizedNumber(c[3])===num));
  if(!num){
   const explicit=entries.filter(c=>scanNorm(c[0])===name);
   // A named alternate-art row lacking a collector number must not pick the base print.
   const narrowed=entries.filter(matchesFinish), exact=narrowed.filter(c=>scanNorm(c[0])===name);
   entries=exact.length?exact:narrowed.length?narrowed:explicit.length?explicit:entries;
  }
  const printing=entries.length===1?entries[0]:null;
  if(!printing)return {printing:null,finish:null};
  // An exact foil-only printing cannot be nonfoil. Older CSVs sometimes
  // wrote 'Standard' for missing finishes. Infer only from the exact record,
  // never from rarity, a sample image, or a name-only match.
  const only=printing[5];
  const intrinsic=set&&num&&only.length===1&&isFoilFinish(only[0])?only[0]:null;
  const finish=intrinsic??matchesFinish(printing);
  return {printing,finish:finish?(finishLabel(finish)==='standard'?0:1):null,displayFinish:intrinsic??row.finish};
 };
}
export function resaleQuote(row,lookup,market){
 const {printing,finish,displayFinish=row.finish}=lookup(row);
 if(typeof row.resalePrice==='number')return {printing,displayFinish,cents:Math.round(row.resalePrice*100),manual:true,updatedAt:null};
 const quote=printing&&finish!==null?market?.prices?.[printing[7]]:null;
 return {printing,displayFinish,cents:quote?.[finish]??null,manual:false,updatedAt:quote?.[finish]!=null?quote[2]:null};
}
export function summarizeValue(rows,quote,quantity=r=>r.owned){
 const out={copies:0,priced:0,manualCopies:0,total:0,avg:null,highest:null,oldest:null};
 for(const r of rows){
  const copies=quantity(r);if(!copies)continue;
  out.copies+=copies;
  const x=quote(r);if(x.cents==null)continue;
  out.priced+=copies;out.total+=copies*x.cents;
  if(x.manual)out.manualCopies+=copies;
  if(x.updatedAt&&(!out.oldest||x.updatedAt<out.oldest))out.oldest=x.updatedAt;
  if(out.highest===null||x.cents>out.highest.cents)out.highest={name:r.name,cents:x.cents};
 }
 if(out.priced)out.avg=Math.round(out.total/out.priced);
 return out;
}

// Display only. Neither a fallback image nor the chosen sample printing can
// provide a quote, change the stored printing, or affect collection counts.
export function representativeArtLookup(catalog){
 const byName=new Map(),byCode=new Map(),sets=catalog?.sets??{};
 for(const card of catalog?.cards??[]){
  if(!card[6])continue;
  for(const name of new Set([scanNorm(card[0]),scanNorm(card[1])])){
   const matches=byName.get(name)??[];matches.push(card);byName.set(name,matches);
  }
  const ref=card[2]+' '+normalizedNumber(card[3]);
  const options=byCode.get(ref)??[];options.push(card);byCode.set(ref,options);
 }
 return row=>{
  const name=scanNorm(row.name);
  const code=String(row.number??'').trim().match(/^([A-Z][A-Z0-9]{1,4})[- ]+(.+)$/i);
  const set=normalizedSet(row.set||code?.[1]||'',sets);
  const number=normalizedNumber(code?.[2]??row.number);
  // Confirmed double-sided token names absent from the primary art catalog.
  // Use the matching Recruit face as a sample, not as the stored printing.
  if(set==='OGN'&&['buff recruit','recruit buff'].includes(name)){
   const chosen=number||'271';
   if(['271','272','273'].includes(chosen))return byCode.get('OGN '+chosen)?.find(x=>/^recruit /.test(scanNorm(x[0])))??null;
   return null;
  }
  if(set==='VEN'&&['empowered recruit','recruit empowered'].includes(name)&&['','T01','T04'].includes(number))
   return byCode.get('VEN T04')?.find(x=>scanNorm(x[0])==='recruit')??null;
  const pair=tokenPairArt(row,catalog,set,number);
  if(pair)return pair;
  const matches=byName.get(name)??[];
  const finish=finishLabel(row.finish);
  const score=x=>(set&&x[2]===set?32:0)+(number&&normalizedNumber(x[3])===number?16:0)+
    (scanNorm(x[0])===name?8:0)+(x[5].some(f=>finishLabel(f)===finish)?4:0)+
    (x[5].includes('Standard')?2:0)+(x[2]==='OPP'?0:1);
  return matches.reduce((best,x)=>!best||score(x)>score(best)?x:best,null);
 };
}
