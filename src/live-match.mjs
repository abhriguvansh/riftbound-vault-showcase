import {scanNorm,runeFooterRefs,normalizedNumber,normalizedSet} from './match.mjs';
export function guideCrop(vw,vh,box,guide,pad=.065){
  if(!vw||!vh||!box.width||!box.height)return null;
  const scale=Math.max(box.width/vw,box.height/vh);
  const dx=(vw*scale-box.width)/2,dy=(vh*scale-box.height)/2;
  const p=guide.width*pad;
  const x=Math.max(0,(guide.left-box.left+dx-p)/scale);
  const y=Math.max(0,(guide.top-box.top+dy-p)/scale);
  return [x,y,Math.min(vw-x,(guide.width+2*p)/scale),Math.min(vh-y,(guide.height+2*p)/scale)];
}
export function liveIdentity(catalog,match){
  const c=catalog.cards[match?.id];return c?[c[1],c[2],c[3].replace(/(?<=\d)[A-Z]$/,'')].join('|'):'';
}
export function evaluateLive(results,catalog,last,{allowTitle=true}={}){
  const top=results[0],id=liveIdentity(catalog,top);
  if(!id||top.score<58)return {id:'',times:0,ready:false};
  const runner=results.find(m=>liveIdentity(catalog,m)!==id);
  const margin=top.score-(runner?.score??0);
  const times=last?.id===id?last.times+1:1;
  const strong=top.reason==='Collector number'&&top.score>=105&&margin>=18;
  const weak=top.score>=58&&margin>=14&&times>=2;
  const exactTimes=top.exactName&&allowTitle?(last?.id===id?(last.exactTimes??0)+1:1):last?.id===id?(last.exactTimes??0):0;
  return {id,times,exactTimes,ready:strong||weak};
}

export const scanPrintingKey=c=>c?[c[0],c[2],c[3]].join('|'):'';

// OCR from one camera capture cannot auto-add a card. A second capture
// must corroborate the same exact printing; alternate crops of one frame
// are not a second observation. Wide fallback can see neighboring cards.
export function confirmLiveCapture(previous,{key='',frame,credible=false,wide=false}){
  if(wide||!key) return previous&&frame-previous.frame<=5?previous:null;
  if(!credible) return previous?.key===key&&frame-previous.frame<=5?previous:null;
  const same=previous?.key===key&&frame-previous.frame<=5;
  return {key,frame,count:same?(previous.frame===frame?previous.count:previous.count+1):1};
}


const tokenFaces=new Set(['baron pit','bird','bomb','brush','buff','empowered','gold','mech','recruit','reflection','sand soldier','shadow clone','sprite','tentacle','xp tracker']);
const tokenIndex=new WeakMap();
const faces=c=>c[9]?.faces??c[0].replace(/ \(.*\)$/,'').split(' // ').map(scanNorm);
export const tokenLabel=c=>c[9]?.label??c[0];
function knownTokens(catalog){
  if(!tokenIndex.has(catalog)){
    const byRef=(set,numero)=>catalog.cards.find(c=>c[2]===set&&c[3]===numero);
    const numbered=[];const add=(c,refs)=>numbered.push({c,refs});
    const pair=(name,set,number,art)=>[name,name,set,number,'',['Standard'],art??null];
    for(const c of catalog.cards){
      const [name,,set,num]=c;
      if(set==='RAD'&&name.includes(' // ')){
        // The catalog keys (such as T01R) distinguish physical pairs.
        // The camera can instead see either face's printed number.
        const rad={bird:'T01',bomb:'T02',buff:'T03',empowered:'T04',gold:'T05',mech:'T06',recruit:'T07'};
        add(c,[num,...faces(c).map(n=>rad[n])].filter(Boolean));
      }else if(set==='OGN'&&/^Recruit \((DE|NX|ZN)\)$/.test(name)){
        add([...c,{faces:['recruit','buff'],label:name+' // Buff'}],[num]);
      }else if(set==='PR'&&name.includes(' // '))add(c,[num]);
    }
    // Physical pair listings supplied by OpenRift:
    // https://openrift.app/cards/recruit, /cards/empowered, /cards/mech and /cards/buff.
    const recruit=byRef('VEN','T04');
    if(recruit){
      const art=recruit[6];
      add(pair('Empowered // Recruit','VEN','T01',art),['T01','T04']);
      add(pair('Mech // Recruit','VEN','T03',art),['T03','T04']);
      add(pair('Mech // Empowered','VEN','T03'),['T03','T01']);
      add(pair('Empowered // Tentacle','VEN','T01'),['T01','T06']);
      add(pair('Empowered // Gold','VEN','T01'),['T01','T02']);
      add(pair('Shadow Clone // Tentacle','VEN','T05'),['T05','T06']);
    }
    const buff=byRef('UNL','T04');
    if(buff)for(const [name,ref] of [['Bird','T02'],['Brush','T03'],['Reflection','T06'],['Sprite','T07'],['XP Tracker','T08']]){
      add(pair('Buff // '+name,'UNL','T04',byRef('UNL',ref)?.[6]??buff[6]),['T04',ref]);
    }
    if(byRef('UNL','T05')){
      const gold=byRef('UNL','T05')[6];
      for(const [name,ref] of [['Baron Pit','T01']])add(pair('Gold // '+name,'UNL','T05',byRef('UNL',ref)?.[6]??gold),['T05',ref]);
    }
    if(byRef('SFD','T03')){
      const gold=byRef('SFD','T03')[6];
      add(pair('Mech // Gold','SFD','T01',gold),['T01','T03']);
      add(pair('Buff // Gold','SFD','T03',gold),['T03']);
      add(pair('Mech // Buff','SFD','T01'),['T01']);
    }
    for(const c of catalog.cards){
      // Keep verified catalog singles only where we haven't identified the
      // numbered face as belonging to known double-sided physical printings.
      if(!c[0].includes(' // ')&&/^T\d/i.test(c[3])&&faces(c).some(n=>tokenFaces.has(n))&&
        !numbered.some(x=>x.c[2]===c[2]&&x.refs.includes(c[3])))add(c,[c[3]]);
    }
    tokenIndex.set(catalog,numbered);
  }
  return tokenIndex.get(catalog);
}
// Double-sided tokens can be stored under either printed side's code while
// the art catalog has only individual faces. Resolve only a known exact pair.
export function tokenPairArt(row,catalog,setOverride,numberOverride){
  if(!catalog?.cards||!String(row.name??'').includes('//'))return null;
  const pairKey=s=>s.split(/\s*\/\/\s*/).map(scanNorm).sort().join('|');
  const name=pairKey(String(row.name)),set=setOverride??normalizedSet(row.set,catalog.sets),num=numberOverride??normalizedNumber(row.number);
  if(!set||!num)return null;
  return knownTokens(catalog).find(({c,refs})=>c[2]===set&&c[6]&&c[0].includes(' // ')&&
    pairKey(c[0])===name&&refs.some(r=>normalizedNumber(r)===num))?.c??null;
}
export function scanTokenChoices(text,catalog,matches,{allowTitle=true}={}){
  const tokens=knownTokens(catalog);
  const lines=String(text??'').split(/\r?\n/).map(scanNorm).filter(Boolean);
  const meaningful=lines.filter(n=>/[a-z]{2}/.test(n));
  const asFace=n=>n.replace(/^\d+ | \d+$/g,'');
  const faceText=n=>{
    const k=asFace(n);
    return /^(?:the )?baron ?pit$/.test(k)?'baron pit':k;
  };
  const seen=[...new Set(meaningful.map(faceText).filter(n=>tokenFaces.has(n)))];
  const labeledBattlefield=meaningful.some(n=>/^(?:token battlefield|battlefield token)$/.test(n));
  const lead=labeledBattlefield&&seen.includes('baron pit')?'baron pit':faceText(meaningful[0]??'');
  const exact=matches.find(m=>m.reason==='Collector number');
  const printing=exact&&catalog.cards[exact.id];
  const setHint=new Set(String(text??'').toUpperCase().match(/\b[A-Z]{2,3}(?=\b|[RT]\d)/g)?.filter(s=>catalog.sets?.[s])??[]);
  const set=printing?.[2]??(setHint.size===1?[...setHint][0]:null);
  const special=String(text??'').toUpperCase().match(/\b(?:([A-Z]{2,3})(?=T))?T[ \t]*[0O]?[ \t]*(\d{1,2})([A-Z]?)(?!\w)/);
  const ref=printing?.[3]??(special&&(!special[1]||special[1]===set)?'T'+special[2].padStart(2,'0')+special[3]:null);
  const inSet=tokens.filter(x=>!set||x.c[2]===set);
  const hasRef=set&&ref&&inSet.some(x=>x.refs.includes(ref));
  if(printing&&!hasRef)return null; // A normal card can mention tokens in its rules.
  const exactPair=inSet.find(x=>lead===scanNorm(x.c[0])&&faces(x.c).length>1);
  // Isolated OCR lines from a rules box aren't a title. A recognized
  // regular card title outranks token words even when its footer is blurred.
  const namedOrdinary=matches.some(m=>m.exactName&&catalog.cards[m.id]&&
    !tokens.some(({c,refs})=>c[2]===catalog.cards[m.id][2]&&refs.includes(catalog.cards[m.id][3])));
  if(namedOrdinary)return null;
  if(!hasRef&&(!allowTitle||!exactPair&&!tokenFaces.has(lead)))return null;
  // Empowered is a rules keyword as well as a marker name. With no printed
  // token ID, only accept an isolated marker title without rules text.
  if(!hasRef&&lead==='empowered'&&meaningful.some(n=>n!==lead&&!/^(?:[a-z]{2,3}|token|empowered token)(?: [a-z]{2,3})?$/.test(n)))return null;
  let options=hasRef?inSet.filter(x=>x.refs.includes(ref)):inSet;
  const bestFace=hasRef?seen.find(n=>options.some(x=>faces(x.c).includes(n))):tokenFaces.has(lead)?lead:null;
  if(bestFace)options=options.filter(x=>faces(x.c).includes(bestFace));
  else if(!hasRef&&!exactPair)return null;
  const both=options.filter(x=>faces(x.c).length>1&&faces(x.c).every(n=>seen.includes(n)));
  const choices=(exactPair?[exactPair]:both.length?both:options).map(x=>x.c);
  if(!choices.length)return null;
  const numberedFace=hasRef&&set==='RAD'?{T01:'bird',T02:'bomb',T03:'buff',T04:'empowered',T05:'gold',T06:'mech',T07:'recruit'}[ref]:
    hasRef&&set==='VEN'?{T01:'empowered',T02:'gold',T03:'mech',T04:'recruit',T05:'shadow clone',T06:'tentacle'}[ref]:null;
  const face=bestFace??numberedFace??(printing?faces(printing)[0]:null)??faces(choices[0])[0];
  return {key:'token:'+(set??'*')+':'+face,choices,face,strong:!!hasRef||!!exactPair};
}

const physicalNames=new WeakMap();
function oneNamedPrinting(printing,catalog){
  if(!physicalNames.has(catalog)){
    const byName=new Map();
    for(const c of catalog.cards)for(const name of new Set([scanNorm(c[0]),scanNorm(c[1])])){
      const keys=byName.get(name)??new Set();keys.add(scanPrintingKey(c));byName.set(name,keys);
    }
    physicalNames.set(catalog,byName);
  }
  return physicalNames.get(catalog).get(scanNorm(printing[1]))?.size===1;
}
export function nextLiveAction(results,catalog,vote,blocked,retryAvoid=''){
  if(!vote.ready||!results.length)return 'wait';
  const best=results[0],printing=catalog.cards[best.id];
  if(!printing||scanPrintingKey(printing)===blocked)return 'wait';
  if(scanPrintingKey(printing)===retryAvoid)return 'review';
  // A repeated exact title can confirm a card only when the catalog has
  // one printing. Never promote a partial title or OCR/number conflict.
  const reliable=best.reason==='Collector number'||
    (best.exactName&&vote.exactTimes>=2&&oneNamedPrinting(printing,catalog));
  return !reliable||results.slice(1).some(m=>
    (liveIdentity(catalog,m)===vote.id&&best.score-m.score<20)||
    (liveIdentity(catalog,m)!==vote.id&&(m.exactName&&!best.exactName||
      (best.reason!=='Collector number'&&(m.exactName||m.reason==='Collector number'))))
  )?'review':'queue';
}
// The printed footer can omit the catalog's promo set, or a camera can
// miss a signature asterisk. Only positive evidence resolves those variants.
const variantIndexes=new WeakMap();
function variantGroup(catalog,id){
  if(!variantIndexes.has(catalog)){
    const groups=new Map(),byId=new Map();
    catalog.cards.forEach((c,i)=>{
      const n=normalizedNumber(c[3]);
      if(!/^\d+\*?$/.test(n)||!c[4])return;
      const key=[scanNorm(c[1]),n.replace(/\*$/,''),c[4]].join('|');
      const ids=groups.get(key)??[];ids.push(i);groups.set(key,ids);
    });
    for(const ids of groups.values()){
      const isPromo=i=>catalog.cards[i][2]==='OPP';
      for(const i of ids){
        const c=catalog.cards[i],own=ids.filter(j=>catalog.cards[j][2]===c[2]);
        const signed=own.filter(j=>/\*$/.test(catalog.cards[j][3]));
        const promo=ids.filter(isPromo),base=ids.filter(j=>!isPromo(j));
        const hasPromo=promo.length>0&&base.length>0;
        const options=hasPromo?ids:own;
        if(hasPromo||signed.length&&own.length>signed.length)byId.set(i,{options,signed,promo:hasPromo?promo:[]});
      }
    }
    variantIndexes.set(catalog,byId);
  }
  return variantIndexes.get(catalog).get(id);
}
export const hasPrintingVariants=(catalog,card)=>!!variantGroup(catalog,catalog.cards.indexOf(card));
export function resolvePrintingVariant(results,catalog,{text='',reference='',badge=''}={}){
  const best=results[0];
  if(!best||best.reason!=='Collector number')return null;
  const group=variantGroup(catalog,best.id);
  if(!group)return null;
  const card=catalog.cards[best.id],num=normalizedNumber(card[3]).replace(/\*$/,'');
  const sameNumber=new RegExp('(?:^|[^a-z0-9])0*'+num+'[ \t]*\\*[ \t]*/[ \t]*'+card[4]+'(?![0-9])','i');
  const signed=group.signed.filter(i=>sameNumber.test(text)||sameNumber.test(reference));
  const promos=group.promo.filter(i=>/^\s*PROMO\s*$/im.test(badge));
  const hits=[...new Set([...signed,...promos])];
  const cards=group.options.map(id=>{
    const c=catalog.cards[id];
    const label=/\*$/.test(c[3])?'Signed':c[2]==='OPP'?'Promo':/overnumbered/i.test(c[0])?'Unsigned overnumber':'Regular printing';
    return {id,score:best.score,reason:label};
  });
  return {match:hits.length===1?cards.find(x=>x.id===hits[0]):null,choices:cards,readBadge:group.promo.length>0,readReference:group.signed.length>0};
}
export function printingTitleChoices(results,catalog,text){
  if(results.some(m=>m.reason==='Collector number'))return [];
  const exact=results.filter(m=>m.exactName),first=exact[0];
  if(first){
    const group=variantGroup(catalog,first.id);
    if(!group||exact.some(m=>!group.options.includes(m.id)))return [];
    return group.options.map(id=>({id,score:58,reason:catalog.cards[id][2]==='OPP'?'Promo':'Check collector number'}));
  }
  const lines=new Set(String(text??'').split(/\r?\n/).map(scanNorm));
  const names=new Set(catalog.cards.filter(c=>/\*$/i.test(c[3])&&c[1].includes(', ')&&
    lines.has(scanNorm(c[1].split(', ').at(-1)))).map(c=>c[1]));
  if(names.size!==1)return [];
  const [name]=names;
  return catalog.cards.flatMap((c,id)=>c[1]===name?[{id,score:58,reason:'Check collector number'}]:[]);
}
export function printingVariantCrop([x,y,w,h],kind){
  return kind==='badge'?[x+w*.445,y+h*.895,w*.11,h*.07]:[x+w*.025,y+h*.927,w*.275,h*.066];
}
export function runeChoices(results,catalog,text=''){
  if(results[0]?.reason==='Collector number'||results.some(m=>m.exactName&&!/ rune$/i.test(catalog.cards[m.id][1])))return [];
  const byCode=results.find(m=>m.reason==='Rune code (check)');
  const first=results.find(m=>m.exactName&&/ rune$/i.test(catalog.cards[m.id][1]));
  if(byCode&&(!first||catalog.cards[byCode.id][1]===catalog.cards[first.id][1]))return [byCode];
  if(first){
    const name=catalog.cards[first.id][1];
    return results.filter(m=>catalog.cards[m.id][1]===name);
  }
  const refs=runeFooterRefs(text,catalog).filter(r=>!r.set);
  if(!refs.length||new Set(refs.map(r=>r.number)).size!==1)return [];
  const code=refs[0].number;
  return catalog.cards.flatMap((c,id)=>c[3]===code&&/ rune$/i.test(c[1])?[{id,score:58,reason:'Rune code · set unreadable'}]:[]);
}

export function scanFinish(finishes){
  const options=finishes??[];
  return {finish:options.find(x=>x==='Standard')??options[0]??'Standard',assumed:options.length!==1};
}
export function liveScanPass(step){
  return [
    {footer:true,angle:0,wide:false},
    {footer:true,strip:true,angle:0,wide:false},
    {footer:false,angle:0,wide:false},
    {footer:false,angle:90,wide:false},
    {footer:false,angle:-90,wide:false},
    {footer:false,angle:0,wide:true},
    {footer:false,angle:0,wide:true,board:true},
  ][step%7];
}
// Landscape battlefields put the title in a band low on the left.
export function battlefieldTitleStrip([x,y,w,h]){
 return [x+w*.06,y+h*.70,w*.40,h*.065];
}
// Printed set/number is in the lower-left. Leave enough height and right
// padding for a tilted card and so OCR doesn't cut off suffixes.
export function collectorStrip([x,y,w,h],padded=false){
  return [x+w*(padded?.025:0),y+h*(padded?.852:.879),w*.86,h*(padded?.145:.119)];
}

// A large neutral-white patch over the collector strip can hide text. Do not
// interpret isolated bright glyphs, or the reflection itself, as a foil signal.
export function collectorGlare(rgba,width,height){
  if(width<8||height<4||rgba.length!==width*height*4)return false;
  let clipped=0,dark=0;
  const bright=new Uint8Array(width*height);
  for(let p=0,i=0;p<bright.length;p++,i+=4){
    const a=Math.min(rgba[i],rgba[i+1],rgba[i+2]),b=Math.max(rgba[i],rgba[i+1],rgba[i+2]);
    if(a>=238&&b-a<=15){bright[p]=1;clipped++;}
    if(b<=166)dark++;
  }
  const area=width*height;
  if(clipped<area*.12||dark<area*.08)return false;
  let solid=0;
  for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
    const p=y*width+x;
    if(bright[p]&&bright[p-1]&&bright[p+1]&&bright[p-width]&&bright[p+width])solid++;
  }
  return solid>=area*.07;
}

export function glareScanDecision({footer,glare,clearRetries,waiting}){
  if(!footer)return {waiting,clearRetries,delay:0};
  if(!glare)return {waiting:false,clearRetries:0,delay:0};
  return {waiting:true,clearRetries:Math.min(2,clearRetries+1),delay:clearRetries<2?115:0};
}
