import {clean,key,parseCSV,folderCount,folderOptions,folderKey,deckSections,moveCopies,folderName,cleanBuyGroups} from './model.mjs';
import {scanNorm,normalizedNumber,normalizedSet} from './match.mjs';
import {marketLookup,resaleQuote} from './market.mjs';
import {detectImportFormat,parseLine,importableLine} from './import-text.mjs';

const names=['name','cardname','card','productname','product','title'];
const amounts=['qty','quantity','count','totalquantity','total','needed','wanted','owned'];
const col=(cols,aliases)=>aliases.map(a=>cols.indexOf(a)).find(i=>i>=0)??-1;
const headings={legend:'legend','champion legend':'legend',champion:'champion','chosen champion':'champion','main':'main','main deck':'main',maindeck:'main',deck:'main',rune:'runes',runes:'runes','rune deck':'runes','rune pool':'runes',battlefield:'battlefields',battlefields:'battlefields',side:'sideboard','side board':'sideboard',sideboard:'sideboard','extra legends':'extra','additional legends':'extra',token:'tokens',tokens:'tokens'};
const headingKey=s=>(()=>{const k=scanNorm(String(s??'').replace(/\s*\(\d+\)\s*:?$/,'').replace(/^#\s*/,''));return Object.hasOwn(headings,k)?headings[k]:'';})();
const groupName=c=>scanNorm(c[1]||c[0]);
const rawFinish=s=>scanNorm(s);
const finishLabel=s=>{
 const n=rawFinish(s);
 if(['normal','regular','non foil','nonfoil'].includes(n))return 'standard';
 if(['holofoil','holo foil'].includes(n))return 'foil';
 return n;
};
export function deckCatalog(catalog){
 const names=new Map(),groups=new Map(),setCodes=catalog?.sets??{};
 for(const c of catalog?.cards??[]){
  for(const n of new Set([scanNorm(c[0]),groupName(c),scanNorm(c[0].replace(/['’]/g,'')),scanNorm((c[1]||c[0]).replace(/['’]/g,''))])){
   const found=names.get(n)??[];found.push(c);names.set(n,found);
  }
  const g=groupName(c),found=groups.get(g)??[];found.push(c);groups.set(g,found);
 }
 const exact=marketLookup(catalog);
 const group=(row)=>{
  const options=names.get(scanNorm(row.name))??[];
  const known=exact(row).printing;
  if(known)return groupName(known);
  const ids=new Set(options.map(groupName));
  return ids.size===1?[...ids][0]:scanNorm(row.name);
 };
 return {names,groups,exact,group,setCodes,role:row=>Object.hasOwn(catalog?.deckRoles??{},group(row))?catalog.deckRoles[group(row)]:null};
}
export function parseDeck(raw,index,fileName=''){
 const result=new Map(),issues=[];
 raw=String(raw??'').replace(/^\uFEFF/,'');
 if(raw.length>300000)return {cards:[],issues:['The deck file is too large. Export just this deck.']};
 const input=[];
 if(detectImportFormat(raw,fileName)==='csv'){
   let table;try{table=parseCSV(raw);}catch(e){return {cards:[],issues:[e.message]};}
   const head=(table.shift()??[]).map(x=>scanNorm(x).replaceAll(' ',''));
   const ri=col(head,['section','zone','category','board']),ni=col(head,names), qi=col(head,amounts), si=col(head,['set','setcode','setname']), ci=col(head,['number','cardnumber','collectornumber','cardid']), fi=col(head,['finish','printing','variant']);
   if(ni<0||qi<0)return {cards:[],issues:['Deck CSV needs a card-name column and a quantity column.']};
   for(const [i,row] of table.entries()){
    if(!row.some(x=>x.trim()))continue;
    input.push({n:i+2,name:row[ni]?.trim(),qty:Number(row[qi]),section:headingKey(row[ri]),set:row[si]?.trim(),number:row[ci]?.trim(),finish:row[fi]?.trim()});
   }
 }else{
   let section='';
   for(const [i,line] of raw.split(/\r\n?|\n/).entries()){
    const t=line.trim(),head=headingKey(t);if(head){section=head;continue;}
    if(!importableLine(t)||!importableLine(t.replace(/\s*\(\d+\)\s*:?$/,'').trim()))continue;
    const d=parseLine(t);
    input.push({...d,section,n:i+1,set:d.code?.[1]??d.setHint,number:d.code?.[2]});
   }
 }
 if(input.length>350)return {cards:[],issues:['Import at most 350 deck-list lines.']};
 for(const r of input){
  const error=s=>issues.push('Line '+r.n+': '+s);
  if(r.error){error(r.error);continue;}
  if(!Number.isSafeInteger(r.qty)||r.qty<1||r.qty>99999){error('Use a positive whole number of copies.');continue;}
  let number=String(r.number??'').trim(),set=String(r.set??'').trim(),name=String(r.name??'').trim();
  const withSet=number.match(/^([A-Z][A-Z0-9]{1,4})[- ]+(.+)$/i);
  if(withSet){if(set&&normalizedSet(set,index.setCodes)!==normalizedSet(withSet[1],index.setCodes)){error('Set and collector code do not match.');continue;}set=withSet[1];number=withSet[2];}
  set=normalizedSet(set,index.setCodes);
  const finish=finishLabel(r.finish),norm=scanNorm(name);
  let options=norm?index.names.get(norm)??[]:[...index.groups.values()].flat();
  if(set)options=options.filter(x=>x[2]===set);
  if(number)options=options.filter(x=>normalizedNumber(x[3])===normalizedNumber(number));
  if(finish)options=options.filter(x=>x[5].some(f=>finishLabel(f)===finish));
  const ids=new Set(options.map(groupName));
  if(!ids.size&&((set==='VEN'&&['empowered recruit','recruit empowered'].includes(norm)&&['','T01','T04'].includes(normalizedNumber(number)))||
    (set==='OGN'&&['buff recruit','recruit buff'].includes(norm)&&!number))&&(!finish||finish==='standard')){
   const paired=set==='VEN'?'Empowered // Recruit':'Buff // Recruit',collector=set==='VEN'?'T01':'';
   const k=[scanNorm(paired),set,collector,finish,r.section].join('|'),qty=r.qty+(result.get(k)?.qty??0);
   if(qty>99999){error('Combined quantity is too high.');continue;}
   result.set(k,{name:paired,set,number:collector,finish:finish?'Standard':'',qty,...(r.section?{section:r.section}:{})});continue;
  }
  if(ids.size!==1){error(ids.size?'More than one card matches “'+name+'”. Add its set and collector number.':'Could not match “'+(name||set+' '+number)+'”. Check the spelling and any printing details.');continue;}
  const exact=options.length===1&&(set||number||scanNorm(options[0][0])!==groupName(options[0]))?options[0]:null;
  const display=options[0][1]||options[0][0];
  const canonicalFinish=finish?options.flatMap(x=>x[5]).find(f=>finishLabel(f)===finish)??r.finish:'';
  const row={name:display,set:exact?.[2]??set,number:exact?.[3]??number,finish:canonicalFinish,qty:r.qty,...(r.section?{section:r.section}:{})};
  const k=[...ids,row.set,row.number,finish,r.section].join('|'),prior=result.get(k);
  if(prior)row.qty+=prior.qty;
  if(row.qty>99999){error('Combined quantity is too high.');continue;}
  result.set(k,row);
 }
 if(!result.size&&!issues.length)issues.push('Paste a deck list or upload a CSV or text file.');
 if(result.size>250)issues.push('A deck can contain up to 250 distinct card entries.');
 return {cards:[...result.values()],issues};
}
export function deckCompareKey(row,deck,index){
 const g=index.group(row);
 return deck.strict&&(row.set||row.number||row.finish)?[g,row.set,normalizedNumber(row.number),finishLabel(row.finish)].join('|'):g;
}
const sameFinish=(a,b)=>finishLabel(a)===finishLabel(b);
function requirementsFor(deck,index,includeTokens=false){
 const buckets=new Map();
 for(const row of deck.cards){
  if(!includeTokens&&isDeckToken(row,index))continue;
  const group=index.group(row);
  const strict=deck.strict&&!!(row.set||row.number||row.finish);
  const k=deckCompareKey(row,deck,index);
  const prior=buckets.get(k);
  if(prior)prior.qty+=row.qty;
  else buckets.set(k,{...row,group,strict,qty:row.qty});
 }
 return [...buckets.values()].sort((a,b)=>Number(b.strict)-Number(a.strict)||
   (Number(!!b.number)+Number(!!b.finish))-(Number(!!a.number)+Number(!!a.finish))||a.name.localeCompare(b.name)||Number(!!b.set)-Number(!!a.set));
}
const acceptsPrinting=(e,c)=>!e.strict||((!e.set||c[2]===e.set)&&(!e.number||normalizedNumber(c[3])===normalizedNumber(e.number))&&(!e.finish||c[5].some(f=>sameFinish(f,e.finish))));
const acceptsRow=(e,a,index)=>!e.strict||(a.printing?
  acceptsPrinting(e,a.printing)&&(!e.finish||sameFinish(a.row.finish,e.finish)):
  (!e.set||normalizedSet(a.row.set,index.setCodes)===e.set)&&(!e.number||normalizedNumber(a.row.number)===normalizedNumber(e.number))&&(!e.finish||sameFinish(a.row.finish,e.finish)));
function groupedStock(rows,index,counts){
 const available=new Map();
 for(const [i,row] of rows.entries()){
  const group=index.group(row),items=available.get(group)??[];
  items.push({row,i,printing:index.exact(row).printing,...counts(row)});available.set(group,items);
 }
 return available;
}
export function planFolderFill(deck,rows,index){
 const folder=deck?.folder;
 if(!folder||['*','unfiled'].includes(folderKey(folder))||deck.storageOnly||!deck.cards?.length)throw Error('Open a saved deck linked to a named folder to use Fill from Unfiled.');
 const available=groupedStock(rows,index,row=>{
  const filed=folderCount(row,folder);
  return {filed,unfiled:filed||(row.folders?.length??0)<40?folderCount(row,''):0};
 });
 const moved=new Map(),remaining=[];
 for(const e of requirementsFor(deck,index)){
  const eligible=(available.get(e.group)??[]).filter(a=>acceptsRow(e,a,index));
  let need=e.qty;
  // Match constrained requirements first. For each, prefer copies already
  // in the destination; never take a copy from a different named folder.
  for(const a of eligible){
   const qty=Math.min(a.filed,need);a.filed-=qty;need-=qty;if(!need)break;
  }
  for(const a of eligible){
   if(!need)break;
   const qty=Math.min(a.unfiled,need);
   if(qty){a.unfiled-=qty;need-=qty;moved.set(a.i,(moved.get(a.i)??0)+qty);}
  }
  if(need){
   const details=e.strict?[e.set,e.number,e.finish].filter(Boolean).join(' · '):'';
   remaining.push({name:e.name,details,qty:need});
  }
 }
 const moves=[...moved].map(([i,qty])=>{
  const {name,set,number,finish}=rows[i],before=folderCount(rows[i],folder);
  return {name,set,number,finish,before,after:before+qty,qty};
 });
 return {
  preview:{folder,moves,remaining,total:moves.reduce((n,r)=>n+r.qty,0),short:remaining.reduce((n,r)=>n+r.qty,0)},
  rows:rows.map((r,i)=>moved.has(i)?moveCopies(r,'',folder,moved.get(i)):r)
 };
}
// Reuse the exact ownership result; only choose which physical copies explain it.
function explainLocations(deck,entries,stock,index){
 const groups=new Map(),target=folderKey(deck.folder);
 for(const entry of entries){
  entry.locations=[];
  if(!entry.owned)continue;
  const items=groups.get(entry.group)??[];items.push(entry);groups.set(entry.group,items);
 }
 for(const [group,list] of groups){
  const supplies=[];
  for(const a of stock.get(group)??[]){
   const matches=list.flatMap((e,i)=>acceptsRow(e,a,index)?[i]:[]);
   if(!matches.length)continue;
   for(const {name,qty} of [...(a.row.folders??[]),{name:'',qty:folderCount(a.row,'')}]){
    if(!qty)continue;
    const key=folderKey(name),rank=target&&key===target?0:!name?1:2;
    supplies.push({name,key,qty,rank,matches});
   }
  }
  supplies.sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name));
  const slots=list.map(e=>({left:e.owned,used:new Map()}));
  // Add supplies in priority order. A path can reroute prior assignments
  // without dropping them, so overlapping strict and flexible lines stay valid.
  for(const supply of supplies){
   let left=supply.qty;
   while(left){
    const queue=[supply],seen=new Map([[supply,null]]);let end=null;
    for(let q=0;q<queue.length&&!end;q++){
     const source=queue[q];
     for(const j of source.matches){
      const slot=slots[j];if(seen.has(slot))continue;
      seen.set(slot,source);
      if(slot.left){end=slot;break;}
      for(const [prior,n] of slot.used)if(n&&!seen.has(prior)){seen.set(prior,slot);queue.push(prior);}
     }
    }
    if(!end)break;
    const path=[];let step=end,qty=Math.min(left,end.left);
    while(step){
     const src=seen.get(step),prev=seen.get(src);
     if(prev)qty=Math.min(qty,prev.used.get(src));
     path.push([step,src,prev]);step=prev;
    }
    for(const [dest,src,prev] of path){
     dest.used.set(src,(dest.used.get(src)??0)+qty);
     if(prev)prev.used.set(src,prev.used.get(src)-qty);
    }
    end.left-=qty;left-=qty;
   }
  }
  for(const [i,e] of list.entries()){
   const byFolder=new Map();
   for(const [src,qty] of slots[i].used){
    if(!qty)continue;
    const prev=byFolder.get(src.key);
    byFolder.set(src.key,{name:src.name,qty:(prev?.qty??0)+qty,rank:src.rank});
   }
   e.locations=[...byFolder.values()].sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name)).map(({name,qty})=>({name,qty}));
  }
 }
}
export function compareDeck(deck,rows,index,market,{includeTokens=false,locate=false,includeOffers=true,includeWantedKeys=false}={}){
 const available=groupedStock(rows,index,row=>({owned:row.owned,wanted:row.wanted}));
 const result=[];
 for(const e of requirementsFor(deck,index,includeTokens)){
  const accepts=c=>acceptsPrinting(e,c);
  const eligible=(available.get(e.group)??[]).filter(a=>acceptsRow(e,a,index));
  const wantedKeys=[];
  const consume=(field,wanted)=>{let left=wanted;for(const a of eligible){const use=Math.min(a[field],left);a[field]-=use;left-=use;
   if(use&&field==='wanted'&&includeWantedKeys)wantedKeys.push([key(a.row),use]);if(!left)break;}return wanted-left;};
  const owned=consume('owned',e.qty),missing=e.qty-owned,listed=consume('wanted',missing);
  const base={...e,owned,missing,listed,addable:missing-listed,...(includeWantedKeys?{wantedKeys}:{})};
  if(!includeOffers){result.push(base);continue;}
  const samePrinting=c=>(!e.set||c[2]===e.set)&&(!e.number||normalizedNumber(c[3])===normalizedNumber(e.number));
  let printed=(index.groups.get(e.group)??[]).filter(accepts);
  if(!e.strict){
   // Prefer an ordinary printing for playable equivalents; leave promos
   // available if that is the only printing the catalog knows.
   const ordinary=printed.filter(c=>scanNorm(c[0])===groupName(c)&&!['OPP','JDG','PRM'].includes(c[2]));
   if(ordinary.length)printed=ordinary;
  }
  const choices=printed.flatMap(c=>(e.strict&&e.finish?c[5].filter(f=>sameFinish(f,e.finish)):c[5]).map(f=>{
   const identity={name:c[0],set:c[2],number:c[3],finish:f};
   const cents=resaleQuote(identity,()=>({printing:c,finish:finishLabel(f)==='standard'?0:1}),market).cents;
   const rank=(f==='Standard'?0:2)+((e.set||e.number)&&!samePrinting(c)?1:0);
   return {identity,printing:c,cents,rank};
  }));
  choices.sort((a,b)=>(a.cents==null)-(b.cents==null)||(a.cents??0)-(b.cents??0)||a.rank-b.rank);
  const offer=choices[0];
  result.push({...base,offer});
 }
 if(locate)explainLocations(deck,result,available,index);
 return result;
}
export function summarizeDeckOverview(deck,rows,index,banned){
 const entries=compareDeck(deck,rows,index,null,{locate:!!deck.folder,includeOffers:false});
 const inFolder=deck.folder?entries.reduce((n,e)=>n+e.locations.filter(l=>folderKey(l.name)===folderKey(deck.folder)).reduce((sum,l)=>sum+l.qty,0),0):null;
 const owned=entries.reduce((n,e)=>n+e.owned,0);
 const total=entries.reduce((n,e)=>n+e.qty,0);
 const rules=checkDeckRules(deck,index,banned);
 const cards=assignDeckSections(deck.cards,index);
 const cover=cards.find(c=>c.section==='champion')??deckSectionCandidates(cards,index)[0]
   ??cards.find(c=>c.section==='legend')??cards.find(c=>c.section==='main')??null;
 return {total,owned,missing:total-owned,inFolder,elsewhere:inFolder===null?null:owned-inFolder,rules,cover};
}
export function planDeckShopping(comparison,rows){
 const next=new Map(rows.map(c=>[key(c),c]));let added=0;
 for(const e of comparison){
  if(!e.addable)continue;
  const identity=e.offer?.identity??{name:e.name,set:e.set,number:e.number,finish:e.finish||'Standard'};
  const k=key(identity),prior=next.get(k);
  const price=prior?.price??(e.offer?.cents!=null?e.offer.cents/100:null);
  next.set(k,clean({...identity,...prior,wanted:(prior?.wanted??0)+e.addable,price}));
  added+=e.addable;
 }
 if(next.size>4000)throw Error('The Vault can hold up to 4,000 printings.');
 return {rows:[...next.values()],added};
}
export function deckWantedCounts(deck,rows,index){
 const counts=new Map();
 for(const e of compareDeck(deck,rows,index,null,{includeOffers:false,includeWantedKeys:true}))
  for(const [k,n] of e.wantedKeys)counts.set(k,(counts.get(k)??0)+n);
 return counts;
}
export function planDeckBuyGroup(deck,groups,id){
 const linked=groups.find(g=>g.deckId===deck.id);
 if(linked){
   if(!linked.deckPaused)return {groups,group:linked,changed:false};
   const {deckPaused,...group}=linked;
   return {groups:groups.map(g=>g.id===group.id?group:g),group,changed:true};
 }
 const name=folderName(deck.name),named=groups.find(g=>folderKey(g.name)===folderKey(name)&&!g.deckId);
 const taken=new Set(['all wanted',...groups.map(g=>folderKey(g.name))]);
 let label=name;
 if(!named)for(let n=2;taken.has(folderKey(label));n++){const suffix=' ('+n+')';label=name.slice(0,60-suffix.length).trim()+suffix;}
 const group={id:named?.id??id,name:named?.name??label,keys:named?.keys??[],deckId:deck.id};
 return {groups:cleanBuyGroups(named?groups.map(g=>g.id===named.id?group:g):[...groups,group]),group,changed:true};
}
export function shoppingUrl(name,printing=null,productId=null){
 if(typeof productId==='string'&&/^\d{1,12}$/.test(productId))return 'https://www.tcgplayer.com/product/'+productId;
 const q=[name,printing?.set,printing?.number].filter(Boolean).join(' ');
 const url=new URL('https://www.tcgplayer.com/search/riftbound-league-of-legends-trading-card-game/product');
 url.searchParams.set('productLineName','riftbound-league-of-legends-trading-card-game');url.searchParams.set('q',q);
 return url.href;
}

export function vaultFolderNames(rows,decks){
 const names=new Map(folderOptions(rows).map(n=>[folderKey(n),n]));
 for(const d of decks)if(d.folder&&!names.has(folderKey(d.folder)))names.set(folderKey(d.folder),d.folder);
 return [...names.values()].sort((a,b)=>a.localeCompare(b));
}
export function folderDecks(rows,decks){
 const linked=new Map(decks.filter(d=>d.folder).map(d=>[folderKey(d.folder),d]));
 return [...decks.filter(d=>!d.storageOnly),...folderOptions(rows).filter(n=>!linked.has(folderKey(n))).map(n=>
   ({id:'folder:'+folderKey(n),name:n,folder:n,cards:[],strict:false,draft:true}))];
}
const isRune=name=>/^(?:fury|calm|mind|body|chaos|order) rune$/.test(name);
export function deckFromFolder(rows,folder,index){
 const entries=new Map();
 for(const row of rows){
   const qty=folderCount(row,folder);
   if(!qty)continue;
   const printing=index.exact(row).printing;
   const card={name:printing?.[1]??row.name,set:printing?.[2]??row.set??'',number:printing?.[3]??row.number??'',finish:'',qty};
   const [sectioned]=assignDeckSections([card],index);
   const k=deckEntryKey(sectioned,index),prior=entries.get(k);
   if(prior){
    if(prior.qty+qty>99999)throw Error('Too many copies of '+card.name+' to save in one deck.');
    prior.qty+=qty;
   }else entries.set(k,sectioned);
 }
 return [...entries.values()];
}
export const isDeckToken=(c,index)=>index.role(c)?.[0]==='token';
export function assignDeckSections(cards,index){
 return cards.map(c=>{
  if(isDeckToken(c,index))return c.section==='tokens'?c:{...c,section:'tokens'};
  if(c.section)return c;
  const type=index.role(c)?.[0]??(isRune(index.group(c))?'runes':'');
  return type&&type!=='token'?{...c,section:type}:c;
 });
}
export function deckEntryKey(c,index){
 return JSON.stringify([index.group(c),c.set??'',normalizedNumber(c.number),finishLabel(c.finish),c.section??'']);
}
export function deckSectionCandidates(cards,index){
 const active=cards.filter(c=>c.section==='legend');
 const tags=active.length===1&&index.role(active[0])?.[0]==='legend'?index.role(active[0]).slice(2):[];
 if(!tags.length)return [];
 const available=cards.filter(c=>{
   const role=index.role(c);
   return (c.section==='main'||c.section==='champion')&&role?.[1]&&role.slice(2).some(t=>tags.includes(t));
 });
 return [...new Map(available.map(c=>[index.group(c),c])).values()];
}
// Quick setup affects just one copy in the decklist, not its owned card or folder.
export function chooseDeckChampion(cards,index,group){
 const sectioned=assignDeckSections(cards,index);
 if(sectioned.some(c=>c.section==='champion'))throw Error('This deck already has a Chosen Champion.');
 const chosen=deckSectionCandidates(sectioned,index).find(c=>c.section==='main'&&index.group(c)===group);
 if(!chosen)throw Error('Choose an eligible Champion unit from this Main Deck.');
 const at=sectioned.indexOf(chosen);
 return cards.flatMap((c,i)=>i!==at?[c]:[
   {...c,qty:1,section:'champion'},...(c.qty>1?[{...c,qty:c.qty-1}]:[])
 ]);
}
export function moveDeckSelections(cards,index,champion='',sideboard={}){
 const candidates=deckSectionCandidates(cards,index);
 const selecting=!!champion&&(champion==='*none'||candidates.some(x=>index.group(x)===champion));
 let chosen=false;
 return cards.flatMap(c=>{
   if(c.section!=='main'&&!(selecting&&c.section==='champion'))return [c];
   const key=deckEntryKey(c,index);
   if(c.section==='champion')c={...c,section:'main'};
   const pick=selecting&&!chosen&&index.group(c)===champion;
   if(pick)chosen=true;
   let qty=c.qty-Number(!!pick);
   const side=Math.max(0,Math.min(qty,Math.floor(Number(sideboard[key]))||0));
   qty-=side;
   return [...(pick?[{...c,qty:1,section:'champion'}]:[]),...(qty?[{...c,qty}]:[]),...(side?[{...c,qty:side,section:'sideboard'}]:[])];
 });
}
const sectionOf=(card,index)=>card.section||(isRune(index.group(card))?'runes':'');
export function formatDeckText(cards,{portable=false}={}){
 const labels=portable?{legend:'Legend',champion:'Champion',main:'MainDeck',battlefields:'Battlefields',runes:'Rune Pool',sideboard:'Sideboard',extra:'Extra Legends',tokens:'Tokens'}:deckSections;
 const lines=c=>c.qty+' '+c.name+(portable?'':(c.set&&c.number?' · '+c.set+'-'+c.number:c.set?' · '+c.set:'')+(c.finish?' ['+c.finish+']':''));
 const text=cards.filter(c=>!c.section).map(lines);
 for(const [key,label] of Object.entries(labels)){
  const entries=cards.filter(c=>c.section===key);
  if(entries.length)text.push('',label+':',...entries.map(lines));
 }
 return text.join('\n').trim();
}
export function checkDeckRules(deck,index,banned){
 const format=deck.format==='2v2'?'2v2':'Standard',problems=[],unassigned=[],notes=[],counts=Object.fromEntries(Object.keys(deckSections).map(k=>[k,0]));
 const counted=new Map(),battlefields=new Map(),bans=new Set();
 const sectioned=assignDeckSections(deck.cards,index);
 for(const c of sectioned){
  const group=index.group(c),section=sectionOf(c,index),rune=isRune(group);
  if(isDeckToken(c,index)){counts.tokens+=c.qty;continue;}
  const ban=banned(c.name);
  if(ban&&(ban.label==='Banned'||ban.label===(format==='2v2'?'2v2 ban':'Standard ban')))bans.add(c.name);
  const type=index.role(c)?.[0];
  if(section==='tokens'){problems.push(c.name+' isn’t a known token. Check its deck section.');continue;}
  if(!section){unassigned.push(c.name);continue;}
  counts[section]+=c.qty;
  if(type&&['legend','battlefields','runes'].includes(type)&&section!==type&&!(type==='legend'&&section==='extra')&&type!=='runes')problems.push(c.name+' belongs in '+deckSections[type]+'.');
  if(section==='champion'&&type&&!index.role(c)?.[1])problems.push(c.name+' isn’t a Champion unit.');
  if(rune&&section!=='runes')problems.push(c.name+' belongs in Runes.');
  if(!rune&&section==='runes')problems.push(c.name+' isn’t a basic rune. Check this entry.');
  if(['champion','main','sideboard'].includes(section)){
   const old=counted.get(group);counted.set(group,{name:c.name,qty:(old?.qty??0)+c.qty});
  }
  if(section==='battlefields')battlefields.set(group,{name:c.name,qty:(battlefields.get(group)?.qty??0)+c.qty});
 }
 for(const name of bans)problems.push(name+' is banned in '+format+' Constructed.');
 for(const {name,qty} of counted.values())if(qty>3)problems.push(name+': '+qty+' copies across the main deck and sideboard (normally at most 3).');
 for(const {name,qty} of battlefields.values())if(qty>1)problems.push(name+' appears more than once among your battlefields.');
 const required=[['legend',1,'Legend'],['champion',1,'chosen Champion'],['runes',12,'Runes']];
 for(const [key,want,label] of required)if(counts[key]>want||(key==='champion'||!unassigned.length)&&counts[key]!==want)problems.push(key==='champion'&&counts[key]===0?'Choose a Champion from the main deck.':label+': '+counts[key]+' / '+want+'.');
 const fields=battlefields.size;
 if(!unassigned.length&&fields<3){
   const gap=3-fields;problems.push('Add '+gap+' different '+(gap===1?'battlefield':'battlefields')+' ('+fields+' of 3 listed).');
 }
 if(counts.battlefields>3||fields>3)problems.push('List exactly 3 battlefields with different names; '+counts.battlefields+' copies are listed.');
 const main=counts.main+counts.champion;
 if(!unassigned.length&&main<40)problems.push('Main Deck: '+main+' / 40, including the chosen Champion.');
 if(main>40)notes.push('Main Deck: '+main+' cards ('+ (main-40) +' above the 40-card minimum). Check that the extra copies are intentional.');
 if(counts.sideboard>10)problems.push('Sideboard: '+counts.sideboard+' cards (up to 10 where allowed).');
 // No catalog domains or champion/type metadata: don't imply that passing
 // structural checks is a full official legality ruling.
 return {format,problems,notes,unassigned:unassigned.length,counts,main,sectionsInferred:sectioned.some((c,i)=>c!==deck.cards[i]),
   status:problems.length?'Not legal for '+format:unassigned.length?'Needs sections':'Structure passes · verify rules'};
}
