export const scanNorm=s=>String(s??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
export const normalizedNumber=s=>String(s??'').toUpperCase().trim().split('/')[0].replace(/^0+(?=\d)/,'');
const ocrNumber=s=>normalizedNumber(s).replace(/^([RT])0+(?=\d)/,'$1');
export const normalizedSet=(s,sets={})=>Object.keys(sets).find(k=>scanNorm(k)===scanNorm(s)||scanNorm(sets[k])===scanNorm(s))??String(s??'').toUpperCase();
const distance=(a,b)=>{let d=Array.from({length:b.length+1},(_,j)=>j);for(let i=1;i<=a.length;i++){const t=[i];for(let j=1;j<=b.length;j++)t[j]=Math.min(t[j-1]+1,d[j]+1,d[j-1]+(a[i-1]!==b[j-1]));d=t;}return d[b.length];};
const indexes=new WeakMap(),runeSets=new WeakMap();
function catalogIndex(catalog){
  const saved=indexes.get(catalog);
  if(saved)return saved;
  const data={codes:new Set(Object.keys(catalog.sets??{})),items:catalog.cards.map(([name,alias,set,number,total],id)=>{
    const num=ocrNumber(number);
    return {id,set,num,total,baseNum:num.replace(/(?<=\d)[A-Z]$/,''),a:scanNorm(alias),b:scanNorm(name)};
  })};
  indexes.set(catalog,data);return data;
}
// These substitutions are scoped to the single digit in a rune footer
// (R01–R06). They must never alter the collector number of a normal card.
export function runeFooterRefs(text,catalog){
 const upper=String(text??'').toUpperCase();
 if(!runeSets.has(catalog)){
   const sets=new Set(catalog.cards.filter(c=>/^R0?[1-6][A-Z]?$/.test(c[3])).map(c=>c[2]));
   runeSets.set(catalog,[...sets].map(k=>[k,k.split('').join('[ \t]*')]));
 }
 const setPatterns=runeSets.get(catalog);
 const lines=upper.split(/\r?\n/);
 const whole=new Set(setPatterns.filter(([,p])=>new RegExp('\\b'+p+'(?=\\b|R[0O1-6])').test(upper)).map(([k])=>k));
 const repaired={I:'1',L:'1',Z:'2',E:'3',A:'4',S:'5',G:'6'};
 return lines.flatMap(line=>{
   const local=setPatterns.filter(([,p])=>new RegExp('\\b'+p+'(?=\\b|R[0O1-6])').test(line)).map(([k])=>k);
   const set=local.length===1?local[0]:whole.size===1?[...whole][0]:'';
   // A set stuck to the rune is often returned without the separator.
   const input=local.reduce((s,k)=>s.replace(new RegExp(k+'(?=R[0O1-6])','g'),k+' '),line);
   return [...input.matchAll(/\bR[ \t.-]*([0O]?)[ \t.-]*([1-6ILZEASG])([A-Z]?)(?!\w)/g)].filter(m=>m[1]||/^[1-6]$/.test(m[2])).map(m=>
     ({set,number:'R0'+(repaired[m[2]]??m[2])+m[3],corrected:!!repaired[m[2]]}));
 });
}
export function matchCards(text,catalog,limit=7){
  text=String(text??'').slice(0,12000);
  const lines=text.split(/\r?\n/).map(scanNorm).filter(Boolean).slice(0,140);
  const combined=' '+lines.join(' ')+' ';
  const upper=text.toUpperCase();
  const {codes,items}=catalogIndex(catalog);
  const refs=[...upper.matchAll(/\b(?:([RT]?\d{1,3}(?:[A-Z]|\*)?)\s*\/\s*(\d{2,3})|([RT]\d{1,3}[A-Z]?))(?=$|[^\w*])/g)].map(m=>[ocrNumber(m[1]||m[3]),m[2]||'']);
  const sets=new Set([...upper.matchAll(/\b[A-Z]{2,3}\b/g)].map(m=>m[0]).filter(x=>codes.has(x)));
  const explicit=[...upper.matchAll(/\b([A-Z]{2,3})[\s\-+·:#]*[\s\-+·:#]+([RT]?\d{1,3}(?:[A-Z]|\*)?)(?![\w*])/g)].filter(m=>codes.has(m[1])).map(m=>[m[1],ocrNumber(m[2])]);
  // Some release footers compress the set and number, and OCR may insert
  // spaces between the letter and digits or read a leading zero as O.
  for(const m of upper.matchAll(/\b([A-Z]{2,3})[\s\-+·:#]*([RT])[ \t]*([0O]?)[ \t]*([1-9]\d?)([A-Z]?)(?![\w*])/g)){
    if(codes.has(m[1])){explicit.push([m[1],ocrNumber(m[2]+m[3].replace('O','0')+m[4]+m[5])]);sets.add(m[1]);}
  }
  const runeRefs=runeFooterRefs(text,catalog);
  const scored=items.map(({id,set,num,total,baseNum,a,b})=>{
    const strength=refs.reduce((best,[nr,den])=>Math.max(best,nr===num&&den&&Number(den)===Number(total)?110:nr===num&&den&&sets.has(set)?70:nr===baseNum&&den&&Number(den)===Number(total)?65:nr===num&&!den&&sets.has(set)?55:0),0);
    const code=explicit.some(([s,nr])=>s===set&&nr===num) || (/^[RT]/.test(num)&&sets.size===1&&sets.has(set)&&refs.some(([nr,den])=>nr===num&&!den));
    const runeRef=runeRefs.find(r=>r.set===set&&ocrNumber(r.number)===num);
    let score=Math.max(strength,code?95:0,runeRef?runeRef.corrected?78:104:0);
    if(score&&sets.has(set))score+=24;
    const isNamed=lines.includes(b)||lines.includes(a);
    if(isNamed)score+=58;
    else if(a.length>=7&&combined.includes(' '+a+' '))score+=28;
    else if(a.length>=9&&lines.some(l=>Math.abs(l.length-a.length)<=2&&distance(l,a)<=(a.length>=15?2:1)))score+=24;
    if(isNamed&&b!==a&&lines.includes(b))score+=18;
    return {id,score,exactName:isNamed,reason:strength>=100||code||runeRef&&!runeRef.corrected||runeRef&&isNamed?'Collector number':runeRef?'Rune code (check)':isNamed?'Card name':score>=24?'Possible match':''};
  }).filter(r=>r.score>=24).sort((a,b)=>b.score-a.score||a.id-b.id);
  return scored.slice(0,limit);
}
