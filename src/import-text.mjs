import {clean,key,parseCSV} from './model.mjs';
import {scanNorm,normalizedNumber,normalizedSet} from './match.mjs';

const heading=/^(?:\[[ \t]*)?(?:(?:main|side)[ \t]*(?:deck|board)?|deck(?:[ \t]+list)?|legend|chosen champion|champion|battlefields?|runes?|collection|buy list|wish[ \t]*list)(?:[ \t]*\d+)?(?:[ \t]*\])?[ \t]*:?$/i;
const ref=/^(?:([A-Z0-9]+)[\s-]+)([A-Z]?\d+[A-Z]?)(?:\/\d+)?$/i;
const inlineRef=/\s*[\[(]([A-Z0-9]+[\s-]+[A-Z]?\d+[A-Z]?(?:\/\d+)?)[\])]$/i;
const finishToken=/^(standard|normal|non[- ]?foil|regular|foil(?: (?:alternate art|showcase))?)$/i;
const languageToken=/^(?:EN|ENG|FR|FRE|DE|GER|ES|SPA|IT|ITA|PT|POR|JA|JP|JPN|KO|KOR|ZH|CN|CHS|CHT|ZHS|ZHT|ZH[-_](?:CN|TW|HANS|HANT))$/i;
const finishEnd=/\s*[\[(](standard|normal|non[- ]?foil|regular|foil(?: (?:alternate art|showcase))?)[\])]$/i;
const finishName=s=>/^(normal|non[- ]?foil|regular)$/i.test(s)?'Standard':s;
const numFor=(n,set)=>normalizedNumber(String(n??'').replace(new RegExp('^'+set.replace(/[^a-z0-9]/gi,'')+'[ -]+','i'),''));
const previewRef=c=>c[0]+' ['+c[2]+' '+c[3]+']';
export function parseLine(line){
 let name=line.replace(/^(?:[-*•]\s+|\d+\.\s+)/,'').trim(), qty=1, finish=null, code=null;
 const prefixed=name.match(/^(\d+)(?:\s*[x×]\s*|\s+)(\S.*)$/i);
 const suffixed=prefixed?null:name.match(/^(.*\S)\s+[x×]\s*(\d+)$/i);
 if(prefixed){qty=Number(prefixed[1]);name=prefixed[2].trim();}
 if(suffixed){qty=Number(suffixed[2]);name=suffixed[1].trim();}
 for(let i=0;i<2;i++){
  const f=name.match(finishEnd);
  if(f){finish=finishName(f[1]);name=name.slice(0,f.index).trim();continue;}
  const r=name.match(inlineRef);
  if(r){code=r[1].match(ref);name=name.slice(0,r.index).trim();continue;}
 }
 // Collection exports often use: 6 Calm Rune · OGN-042 · EN.
 const parts=name.split(/\s*[·•|]\s*/);let setHint=null;
 if(parts.length>1&&parts[0]&&(ref.test(parts[1])||/^[a-z]{2,5}$/i.test(parts[1]))){
  const metadata=parts.slice(2).filter(Boolean), finishes=metadata.filter(x=>finishToken.test(x));
  if(finishes.length>1||metadata.some(x=>!languageToken.test(x)&&!finishToken.test(x))){
   return {name,qty,finish,code,error:'Unrecognized printing details. Use a set, collector code if available, and optional finish.'};
  }
  name=parts[0];code=parts[1].match(ref);setHint=code?null:parts[1];if(finishes[0])finish=finishName(finishes[0]);
 }
 if(!code&&ref.test(name)){code=name.match(ref);name='';}
 return {name,qty,finish,code,setHint};
}

// Stock Lux Proving Grounds deck from the publisher's English play guide.
// IDs are checked against the Vault catalog. The battlefield is optional in
// recognition, since name-only exports sometimes omit it.
const LUX_STOCK=[
 ['Eager Apprentice',2,'OGN 84'],['Falling Comet',3,'OGN 85'],['Lecturing Yordle',3,'OGN 87'],
 ['Mega-Mech',2,'OGN 88'],['Mind Rune',6,'OGN 89'],['Stupefy',3,'OGN 95'],
 ['Ravenbloom Student',3,'OGN 103'],['Singularity',3,'OGN 105'],['Back to Back',3,'OGN 206'],
 ['Daring Poro',3,'OGN 210'],['Order Rune',6,'OGN 214'],['Vanguard Sergeant',3,'OGN 219'],
 ['Lux, Illuminated',2,'OGS 6'],['Blast of Power',3,'OGS 12'],['Lux, Crownguard',2,'OGS 14'],
 ['Vanguard Attendant',3,'OGS 16'],['Lux, Lady of Luminosity',1,'OGS 21'],['Final Spark',2,'OGS 22']
];
const luxProfile=new Map([...LUX_STOCK,['Startipped Peak',1,'OGN 288']].map(([name,qty,ref])=>[scanNorm(name),{qty,ref}]));
function stockName(name){
 const k=scanNorm(name);
 return k==='lux lady of luminosity starter'||k==='lady of luminosity starter'||k==='lady of luminosity'?'lux lady of luminosity':k;
}
export const importableLine=(line)=>line&&!line.startsWith('#')&&!line.startsWith('//')&&!heading.test(line);
function matchesLuxStock(lines){
 const counts=new Map();
 for(const line of lines){
  const {name,qty,error}=parseLine(line),k=stockName(name);
  if(error||!luxProfile.has(k)||!Number.isInteger(qty)||qty<1)return false;
  counts.set(k,(counts.get(k)??0)+qty);
 }
 return LUX_STOCK.every(([name,qty])=>counts.get(scanNorm(name))===qty)&&
   (!counts.has('startipped peak')||counts.get('startipped peak')===1);
}

export function detectImportFormat(raw,fileName=''){
 if(/\.csv$/i.test(fileName??''))return 'csv';
 const line=String(raw??'').replace(/^\uFEFF/,'').trimStart().split(/\r\n?|\n/,1)[0];
 try{
  const header=parseCSV(line)[0]?.map(cell=>scanNorm(cell).replace(/ /g,''))??[];
  if(header.length>1&&header.some(v=>['name','cardname','card','productname','product','title'].includes(v))&&header.some(v=>['quantity','qty','count','totalquantity','total','owned','alreadyown','ownedquantity','wanted','needed','buyforbothbuilt','buyquantity','tobuy','set','setcode','setname','group','number','cardnumber','collectornumber','cardid','finish','foil','regular','normalquantity','regularquantity','nonfoil','nonfoilquantity','foilquantity','printing','variant','edition','tags','notes'].includes(v)))return 'csv';
 }catch{}
 return 'text';
}

export function importText(raw,target,catalog,current=[]){
 if(!['owned','wanted'].includes(target))throw Error('Full Vault backups must be imported as CSV.');
 const lines=String(raw??'').replace(/^\uFEFF/,'').split(/\r\n?|\n/);
 if(lines.length>4500)throw Error('Import at most 4,500 lines at a time.');
 const stockLux=matchesLuxStock(lines.map(s=>s.trim()).filter(importableLine));let stockApplied=0;
 const byName=new Map(),byRef=new Map(), existing=new Map(), rowsByKey=new Map(), issues=[];
 const id=(n,s,no,f)=>[scanNorm(n),s,no,scanNorm(f)].join('\x1f');
 const setOf=s=>normalizedSet(s,catalog.sets);
 for(const c of catalog.cards){
  const n=scanNorm(c[0]), nk=byName.get(n)??[];nk.push(c);byName.set(n,nk);
  const refKey=c[2]+' '+normalizedNumber(c[3]);
  const rk=byRef.get(refKey)??[];rk.push(c);byRef.set(refKey,rk);
 }
 for(const c of current){
  const s=setOf(c.set);
  const k=id(c.name,s,numFor(c.number,s),c.finish);const group=existing.get(k)??[];group.push(c);existing.set(k,group);
 }
 let skipped=0;
 const issue=(n,s)=>issues.push('Line '+n+': '+s);
 for(const [i,l] of lines.entries()){
  const line=l.trim(),n=i+1;
  if(!importableLine(line))continue;
  const {name,qty,finish,code,setHint,error}=parseLine(line),norm=scanNorm(name);
  if(error){issue(n,error);continue;}
  if(!Number.isSafeInteger(qty)||qty<1||qty>99999){issue(n,'Use a whole quantity from 1 to 99,999.');continue;}
  let options=code?(byRef.get(setOf(code[1])+' '+normalizedNumber(code[2]))??[]):byName.get(norm)??[];
  const codeSet=setOf(code?.[1]??setHint??'');
  const originsToken=codeSet==='OGN'&&['buff recruit','recruit buff'].includes(norm);
  if(code&&norm)options=options.filter(c=>scanNorm(c[0])===norm||scanNorm(c[1])===norm||
    (originsToken&&/^Recruit \((?:DE|NX|ZN)\)$/.test(c[0])));
  if(setHint)options=options.filter(c=>c[2]===codeSet);
  if(stockLux&&!code&&!setHint&&!finish){
   const stock=(byRef.get(luxProfile.get(stockName(name)).ref)??[]).filter(c=>
    (stockName(c[0])===stockName(name)||stockName(c[1])===stockName(name))&&c[5].includes('Standard'));
   if(stock.length===1){options=stock;stockApplied++;}
  }
  if(originsToken&&!code){
   // Origins has multiple Recruit/Buff tokens. Preserve the set-only row
   // from a collection export without picking a specific numbered printing.
   options=[['Buff // Recruit','','OGN','','',finish?[finish]:['Standard']]];
  }
  // The Showdown token is one physical card. OpenRift exports VEN-T01
  // (Empowered) or VEN-T04 (Recruit) depending on which face leads.
  const vendettaPair=codeSet==='VEN'&&['empowered recruit','recruit empowered'].includes(norm)
   &&(!code||['T01','T04'].includes(normalizedNumber(code[2])));
  if(vendettaPair)options=[['Empowered // Recruit','','VEN','T01','',['Standard']]];
  if(finish)options=options.filter(c=>c[5].some(f=>scanNorm(f)===scanNorm(finish)));
  if(!options.length){issue(n,'No exact match for “'+line.slice(0,150)+'”. Check the spelling, number, or finish.');continue;}
  if(options.length>1){issue(n,'More than one printing. Try '+options.slice(0,4).map(previewRef).join(' or ')+'.');continue;}
  const [label,base,set,number,,finishes]=options[0];
  const selectedFinish=finish?finishes.find(f=>scanNorm(f)===scanNorm(finish)):
   finishes.includes('Standard')?'Standard':finishes.length===1?finishes[0]:null;
  if(!selectedFinish){issue(n,'Add the finish in brackets for '+label+'.');continue;}
  const normalized=normalizedNumber(number);
  const matches=existing.get(id(label,set,normalized,selectedFinish))??(stockLux&&base?existing.get(id(base,set,normalized,selectedFinish)):null)??[];
  if(matches.length>1){issue(n,label+' already has duplicate records in the Vault. Resolve them before importing this printing.');continue;}
  const actual=matches[0];
  const candidate=clean({name:actual?.name??label,set:actual?.set??set,number:actual?.number??number,finish:actual?.finish??selectedFinish,[target]:qty});
  const k=key(candidate), amount=(rowsByKey.get(k)?.[target]??0)+qty;
  if(amount>99999){issue(n,'The combined quantity for '+label+' is above 99,999.');continue;}
  rowsByKey.set(k,clean({...candidate,[target]:amount}));
 }
 return {rows:[...rowsByKey.values()],issues,skipped,...(stockApplied?{profile:'Lux Proving Grounds'}:{})};
}

export function describeImport(before,after,target){
 const keyMap=new Map(before.map(c=>[key(c),c])),newMap=new Map(after.map(c=>[key(c),c]));
 const active=(c)=>c&&(target==='backup'?c.owned||c.wanted:c[target]);
 const delta=(b,a)=>target==='backup'?(a?.owned??0)-(b?.owned??0)+(a?.wanted??0)-(b?.wanted??0):(a?.[target]??0)-(b?.[target]??0);
 let added=0,updated=0,removed=0,more=0,less=0;
 for(const k of new Set([...keyMap.keys(),...newMap.keys()])){
  const b=keyMap.get(k),a=newMap.get(k);
  if(!active(b)&&active(a))added++;
  else if(active(b)&&!active(a))removed++;
  else if(active(b)&&active(a)&&JSON.stringify(b)!==JSON.stringify(a))updated++;
  const amount=delta(b,a);if(amount>0)more+=amount;else less-=amount;
 }
 return {added,updated,removed,more,less};
}
