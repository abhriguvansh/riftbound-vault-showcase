const str=(s,n)=>String(s??'').trim().slice(0,n);
const int=(n)=>{const x=Number(n??0);if(!Number.isInteger(x)||x<0||x>99999)throw Error('Quantities must be whole numbers from 0 to 99,999.');return x;};
const norm=s=>String(s??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ').replace(/[’‘]/g,"'");
export const rawKey=c=>[c.name,c.set,c.number,c.finish].map(norm).join('\x1f');
export const key=rawKey;
export const folderName=s=>str(s,60).replace(/\s+/g,' ');
export const folderKey=s=>norm(folderName(s));
export const folderOptions=rows=>[...new Map(rows.flatMap(c=>(c.folders??[]).map(f=>[folderKey(f.name),f.name]))).values()].sort((a,b)=>a.localeCompare(b));
export const folderCount=(c,filter)=>filter==='*'?c.owned:filter===''?c.owned-(c.folders??[]).reduce((t,f)=>t+f.qty,0):(c.folders??[]).find(f=>folderKey(f.name)===folderKey(filter))?.qty??0;
export function normalizeAddedAt(value){
  const raw=String(value??'').trim();
  if(!raw)return null;
  const day=raw.slice(0,10), parsed=Date.parse(day);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(parsed)||new Date(parsed).toISOString().slice(0,10)!==day)
    throw Error('Use YYYY-MM-DD for Date added.');
  if(raw===day)return day;
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(raw)||!Number.isFinite(Date.parse(raw)))
    throw Error('Use YYYY-MM-DD or an ISO timestamp for Date added.');
  return new Date(raw).toISOString();
}
export function dateOwnedRows(previous,next,{restoreBackup=false,editSource=null,editTarget=null,now=new Date().toISOString()}={}){
  const before=new Map(previous.map(c=>[key(c),c]));
  const after=new Set(next.map(key));
  const carried=editSource&&editTarget&&!after.has(editSource)&&!before.has(editTarget)?before.get(editSource):null;
  return next.map(c=>{
    if(!c.owned||c.addedAt)return c;
    const prior=before.get(key(c))??(key(c)===editTarget?carried:null);
    if(prior?.owned)return prior.addedAt?{...c,addedAt:prior.addedAt}:c;
    return restoreBackup?c:{...c,addedAt:now};
  });
}
export function newestOwnedFirst(a,b){
  return (b.addedAt?Date.parse(b.addedAt):-Infinity)-(a.addedAt?Date.parse(a.addedAt):-Infinity)||0;
}
export function clean(c){
  if(!c || typeof c!=='object')throw Error('Invalid card.');
  const {name,set,number,finish,owned,wanted,deck,priority,price,note}=c;
  if(!str(name,180))throw Error('A card name is required.');
  const p=price==null||String(price).trim()===''?null:Number(price);
  if(p!==null&&(!Number.isFinite(p)||p<0||p>999999))throw Error('Unit estimate must be a positive amount or blank.');
  const resale=c.resalePrice==null||String(c.resalePrice).trim()===''?null:Number(c.resalePrice);
  if(resale!==null&&(!Number.isFinite(resale)||resale<0||resale>999999))throw Error('Resale estimate must be between $0 and $999,999, or left blank.');
  const quantity=int(owned),addedAt=quantity?normalizeAddedAt(c.addedAt):null,groups=new Map();
  if(c.folders!=null&&(!Array.isArray(c.folders)||c.folders.length>40))throw Error('Too many folder assignments for this printing.');
  for(const f of c.folders??[]){
    const n=folderName(f?.name),qty=int(f?.qty);if(n&&qty){const k=folderKey(n),old=groups.get(k);groups.set(k,{name:old?.name??n,qty:(old?.qty??0)+qty});}
  }
  const folders=[...groups.values()];
  if(folders.reduce((t,f)=>t+f.qty,0)>quantity)throw Error('Owned quantity cannot be lower than the number of copies in folders.');
  return {name:str(name,180),set:str(set,80),number:str(number,35),finish:str(finish,55)||'Standard',owned:quantity,wanted:int(wanted),deck:str(deck,100),priority:['High','Normal','Low'].includes(priority)?priority:'Normal',price:p===null?null:Math.round(p*100)/100,...(resale===null?{}:{resalePrice:Math.round(resale*100)/100}),note:str(note,450),...(addedAt?{addedAt}:{}),...(folders.length?{folders}:{})};
}
export function parseCSV(s){
  s=s.replace(/^\uFEFF/,'');const out=[];let row=[],field='',quoted=false,closed=false;
  for(let i=0;i<s.length;i++){const c=s[i];
    if(quoted){if(c==='"'){if(s[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
    if(c===','||c==='\r'||c==='\n'){row.push(field);field='';closed=false;if(c!==','){if(c==='\r'&&s[i+1]==='\n')i++;out.push(row);row=[];}continue;}
    if(closed){if(/\s/.test(c))continue;throw Error('Unexpected text after a quoted CSV cell.');}
    if(c==='"'&&!field){quoted=true;continue;}field+=c;
  }
  if(quoted)throw Error('An opening quote has no matching closing quote.');
  if(field||row.length||closed)out.push([...row,field]);return out;
}
const cols=['Name','Set','Card Number','Finish','Owned','Wanted','Deck','Priority','Unit Estimate','Notes','Folder allocations','Resale estimate USD','Date added'];
export function exportCSV(rows){const quote=v=>{let s=String(v??''); if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}; return [cols.join(','),...rows.map(c=>[c.name,c.set,c.number,c.finish,c.owned,c.wanted,c.deck,c.priority,c.price,c.note,c.folders?.length?JSON.stringify(c.folders):'',c.resalePrice,c.addedAt].map(quote).join(','))].join('\r\n')+'\r\n';}
export function importCSV(s, target){
 const lines=parseCSV(s).filter(a=>a.some(v=>v.trim()));const headers=(lines.shift()??[]).map(v=>norm(v).replace(/[^a-z0-9]/g,''));
 const idx=(...names)=>names.map(x=>headers.indexOf(x)).find(v=>v>=0)??-1;
 const ni=idx('name','cardname','card','productname','product','title'), si=idx('set','setname','edition','setcode','group'), ci=idx('cardnumber','collectornumber','number','cardid'), fi=idx('finish','printing','variant','foil','isfoil','treatment'), qi=idx('quantity','qty','count','totalquantity','total'), oi=idx('owned','alreadyown','ownedquantity'), wi=idx('wanted','needed','buyforbothbuilt','buyquantity','wantquantity','tobuy','buy'), ri=idx('regular','normal','nonfoil','normalquantity','regularquantity','nonfoilquantity'), fq=idx('foilquantity','foilcount','quantityfoil'), di=idx('deck','deckname','tags'), pi=idx('priority','shoppingpriority'), mi=idx('unitestimate','approxunitpriceusd','maxprice','unitprice'), ti=idx('notes','note'),bi=idx('folderallocations'),vi=idx('resaleestimateusd','resalepriceusd'),ai=idx('dateadded','addedat');
 if(ni<0)throw Error('No card-name column found. Use Name, Card Name, or Card.');
 if(lines.length>4000)throw Error('Import at most 4,000 rows at a time.');
 if(target==='backup'&&(oi<0||wi<0))throw Error('A Vault backup needs both Owned and Wanted columns.');
 const map=new Map();let skipped=0;
 for(let n=0;n<lines.length;n++){const row=lines[n],v=i=>i<0?'':(row[i]??'').trim().replace(/^'(?=\s*[=+@-])/,'');
 const read=(owned,wanted,finish)=>{
  const price=v(mi).replace(/^\$/,'');
  let c;try{c=clean({name:v(ni),set:v(si),number:v(ci),finish,owned,wanted,addedAt:v(ai),deck:v(di),priority:/^high$/i.test(v(pi))?'High':/^low$/i.test(v(pi))?'Low':'Normal',price:price&&!isNaN(Number(price))?price:null,note:v(ti),resalePrice:target==='wanted'?null:v(vi),folders:target==='backup'&&v(bi)?JSON.parse(v(bi)):undefined});}catch(e){throw Error('Data row '+(n+1)+': '+e.message);}
  if(!c.owned&&!c.wanted){skipped++;return;}
  const k=key(c), old=map.get(k);if(old)c=clean({...c,owned:old.owned+c.owned,wanted:old.wanted+c.wanted,addedAt:[old.addedAt,c.addedAt].filter(Boolean).sort()[0],folders:[...(old.folders??[]),...(c.folders??[])]});
  map.set(k,c);
 };
 if(!v(ni)){skipped++;continue;}
 let finish=v(fi);
 if(/^(yes|true|1|foil|holo)$/i.test(finish))finish='Foil';
 else if(/^(no|false|0|normal|non.?(foil|holo)|regular)$/i.test(finish))finish='Standard';
 if(target==='owned'&&ri>=0&&fq>=0){read(v(ri)||0,0,'Standard');read(v(fq)||0,0,'Foil');continue;}
 const amount=idx(...(target==='wanted'?['wanted','needed','buyforbothbuilt','buyquantity','wantquantity','tobuy','buy','quantity','qty','count','totalquantity','total']:['owned','alreadyown','ownedquantity','quantity','qty','count','totalquantity','total']));
 if(target==='backup')read(v(oi)||0,v(wi)||0,finish);
 else if(target==='wanted')read(0,amount<0?1:v(amount)||0,finish);
 else read(amount<0?1:v(amount)||0,0,finish);
 }
 return {rows:[...map.values()],skipped};
}
export function mergeCSV(current,incoming,target,mode){
 const map=new Map((mode==='replace'&&target==='backup'?[]:current).map(c=>[key(c),{...c}]));
 incoming.forEach(c=>{const before=map.get(key(c));
   if(!before||target==='backup'){map.set(key(c),c);return;}
   const field=target==='owned'?'owned':'wanted';
   const next=mode==='add'?before[field]+c[field]:c[field];
   map.set(key(c),clean({...before,[field]:next,deck:before.deck||c.deck,note:before.note||c.note,price:before.price??c.price,resalePrice:before.resalePrice??c.resalePrice,addedAt:before.addedAt??c.addedAt}));
 });
 if(mode==='replace'&&target!=='backup'){
   const incomingKeys=new Set(incoming.map(key));
   for(const [k,c] of map)if(!incomingKeys.has(k)){
     if(target==='owned'&&c.folders?.length)throw Error('This import would remove copies assigned to folders. Use Set quantities or a full Vault backup instead.');
     c[target==='owned'?'owned':'wanted']=0;
   }
 }
 return [...map.values()].filter(c=>c.owned||c.wanted);
}

export function applyScanQueue(current,queue,folder,findPrinting=(rows,c)=>rows.find(x=>key(x)===key(c))){
  if(!Array.isArray(queue)||!queue.length||queue.length>200)throw Error('Scan between 1 and 200 copies before saving.');
  const output=[...current],n=folderName(folder);
  const canonical=folderOptions(current).find(f=>folderKey(f)===folderKey(n))??n;
  for(const {card,reduce,finishChoices} of queue){
    if(finishChoices?.length)throw Error('Choose the finish for each queued card before saving.');
    const before=findPrinting(output,card);
    const allocated=(before?.folders??[]).map(f=>({...f}));
    if(canonical){
      const existing=allocated.find(f=>folderKey(f.name)===folderKey(canonical));
      if(existing)existing.qty++;else allocated.push({name:canonical,qty:1});
    }
    const next=clean({...(before??card),owned:(before?.owned??0)+1,wanted:Math.max(0,(before?.wanted??0)-(reduce?1:0)),folders:allocated});
    if(before)output[output.indexOf(before)]=next;else output.push(next);
  }
  if(output.length>4000)throw Error('The vault can store up to 4,000 printings.');
  return output;
}

export function moveCopies(card,from,to,amount){
  const n=int(amount),available=folderCount(card,from);
  if(!n||n>available)throw Error('Choose a quantity between 1 and '+available+'.');
  if(from==='*'||to==='*'||folderKey(from)===folderKey(to))throw Error('Choose two different folders.');
  const allocations=(card.folders??[]).map(f=>({...f}));
  if(from)allocations.find(f=>folderKey(f.name)===folderKey(from)).qty-=n;
  if(to){
    const target=allocations.find(f=>folderKey(f.name)===folderKey(to));
    if(target)target.qty+=n;else allocations.push({name:to,qty:n});
  }
  return clean({...card,folders:allocations.filter(f=>f.qty)});
}

export function resizeScanBatch(queue,group,count){
  if(!group||!Number.isSafeInteger(count)||count<1)return null;
  const index=queue.findIndex(x=>x.scanGroup===group);
  if(index<0)return null;
  const entry=queue[index],next=queue.filter(x=>x.scanGroup!==group);
  if(count+next.length>200)return null;
  next.splice(index,0,...Array.from({length:count},()=>entry));
  return next;
}

export function scanDraft(raw){
  const blank={queue:[],folder:'',newName:'',scanId:null};
  if(!raw)return blank;
  try{
    const d=JSON.parse(raw);
    if(!Array.isArray(d.queue)||d.queue.length>200)return blank;
    const queue=d.queue.map(({card,reduce,finishChoices,scanGroup,finishOptions,finishAssumed})=>{
      const {name,set,number,finish}=clean(card);
      const group=typeof scanGroup==='string'&&/^[a-f0-9-]{36}$/.test(scanGroup)?{scanGroup}:{};
      if(finishChoices!=null){
        if(!Array.isArray(finishChoices)||finishChoices.length<2||finishChoices.length>12||finishChoices.some(x=>typeof x!=='string'||!str(x,55)))throw Error('Invalid finish choices.');
        return {card:{name,set,number,finish:''},reduce:false,finishChoices:[...new Set(finishChoices.map(x=>str(x,55)))],...group};
      }
      const options=Array.isArray(finishOptions)?[...new Set(finishOptions.filter(x=>typeof x==='string').map(x=>str(x,55)).filter(Boolean))].slice(0,12):[];
      return {card:{name,set,number,finish},reduce:reduce===true,...group,...(options.length>1&&options.includes(finish)?{finishOptions:options,finishAssumed:finishAssumed===true}:{})};
    });
    return {queue,folder:str(d.folder,65),newName:str(d.newName,60),scanId:queue.length&&typeof d.scanId==='string'&&/^[a-f0-9-]{36}$/.test(d.scanId)?d.scanId:null};
  }catch{return blank;}
}

export const cardTags=value=>[...new Map(str(value,100).split(',').map(s=>s.trim()).filter(Boolean).map(s=>[norm(s),s])).values()];

export function importToNewFolder(current,incoming,folder,mode){
  const name=folderName(folder),label=folderKey(name);
  if(!label||['unfiled','all folders','*'].includes(label))throw Error('Enter a name for the new folder.');
  if(folderOptions(current).some(f=>folderKey(f)===label))throw Error('A folder with that name already exists. Choose a new name.');
  if(!['update','add'].includes(mode))throw Error('Use Set counts or Add extra copies for a new folder.');
  const next=new Map(current.map(c=>[key(c),c]));let filed=0,added=0;
  for(const c of incoming){
    if(!c.owned)continue;
    const k=key(c),before=next.get(k),unfiled=before?folderCount(before,''):0;
    const reused=mode==='update'?Math.min(unfiled,c.owned):0,extra=c.owned-reused;
    filed+=reused;added+=extra;
    const allocations=(before?.folders??[]).map(f=>({...f}));
    const same=allocations.find(f=>folderKey(f.name)===label);
    if(same)same.qty+=c.owned;else allocations.push({name,qty:c.owned});
    next.set(k,clean({...c,...before,owned:(before?.owned??0)+extra,
      deck:before?.deck||c.deck,note:before?.note||c.note,price:before?.price??c.price,
      resalePrice:before?.resalePrice??c.resalePrice,folders:allocations}));
  }
  return {rows:[...next.values()],name,filed,added};
}

// UI treatment follows the recorded finish, not the image or variant name.
export function isFoilFinish(value){
  const finish=norm(value).replace(/[^a-z0-9]+/g,' ').trim();
  return !/\b(?:non|not|no|un)\s*(?:holo\s*)?foil\b/.test(finish)&&/\b(?:holo)?foil\b/.test(finish);
}

export const deckSections=Object.freeze({legend:'Legend',champion:'Chosen Champion',main:'Main Deck',runes:'Runes',battlefields:'Battlefields',sideboard:'Sideboard',extra:'Extra Legends',tokens:'Tokens'});
export function cleanDecks(source){
 if(!Array.isArray(source)||source.length>100)throw Error('The Vault can save up to 100 decks or folder settings.');
 const ids=new Set(),folders=new Set();
 return source.map(d=>{
   if(!d||typeof d!=='object'||typeof d.id!=='string'||!/^[a-f0-9-]{36}$/.test(d.id)||ids.has(d.id))throw Error('Invalid or duplicate deck.');
   ids.add(d.id);
   const folder=folderName(d.folder),f=folderKey(folder),name=folder||str(d.name,100);
   if(folder&&(!f||f==='*'||f==='unfiled'||folders.has(f)))throw Error('Each named folder can link to only one deck.');
   if(folder)folders.add(f);
   if(!name||!Array.isArray(d.cards)||(!folder&&!d.cards.length)||d.cards.length>250)throw Error('A deck needs a name and up to 250 card entries.');
   const format=d.format==='2v2'?'2v2':'standard';
   return {id:d.id,name,strict:d.strict===true,...(folder?{folder,storageOnly:d.storageOnly===true}:{}),...(format==='2v2'?{format}:{}),...(str(d.rulesReviewed,40)?{rulesReviewed:str(d.rulesReviewed,40)}:{}),cards:d.cards.map(c=>{
     if(!c||typeof c!=='object')throw Error('Invalid deck card.');
     const name=str(c.name,180),qty=int(c.qty);
     if(!name||!qty)throw Error('Every deck card needs a name and a positive quantity.');
     return {name,qty,set:str(c.set,80),number:str(c.number,35),finish:str(c.finish,55),...(Object.hasOwn(deckSections,c.section)?{section:c.section}:{})};
   })};
 });
}

export function renameFolderData(rows,decks,from,to){
 const wanted=folderKey(from),target=folderName(to),nextKey=folderKey(target);
 if(!wanted||wanted==='*'||wanted==='unfiled'||!nextKey||nextKey==='*'||nextKey==='unfiled')throw Error('Use a named folder other than “Unfiled”.');
 const all=[...folderOptions(rows),...decks.flatMap(d=>d.folder?[d.folder]:[])];
 if(!all.some(n=>folderKey(n)===wanted))throw Error('This folder no longer exists.');
 if(wanted!==nextKey&&all.some(n=>folderKey(n)===nextKey))throw Error('A folder with that name already exists.');
 let rowsChanged=false,decksChanged=false;
 const nextRows=rows.map(row=>{
   if(!row.folders?.some(f=>folderKey(f.name)===wanted&&f.name!==target))return row;
   rowsChanged=true;
   return {...row,folders:row.folders.map(f=>folderKey(f.name)===wanted?{...f,name:target}:f)};
 });
 const nextDecks=decks.map(d=>{
   if(!d.folder||folderKey(d.folder)!==wanted||d.folder===target&&d.name===target)return d;
   decksChanged=true;
   return {...d,folder:target,name:target};
 });
 return {name:target,rows:nextRows,decks:nextDecks,rowsChanged,decksChanged};
}


export function cleanBuyGroups(source){
 if(!Array.isArray(source)||source.length>40)throw Error('Use up to 40 shopping groups.');
 const ids=new Set(),names=new Set(),decks=new Set();
 return source.map(g=>{
   const name=folderName(g?.name),norm=folderKey(name),id=g?.id;
   if(!name||norm==='all wanted'||names.has(norm)||typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id)||ids.has(id))
     throw Error('Enter a unique shopping group name.');
   if(!Array.isArray(g.keys)||g.keys.length>4000||g.keys.some(k=>typeof k!=='string'||k.length>400||k.split('\x1f').length!==4))
     throw Error('Invalid shopping group cards.');
   const deckId=g.deckId??null;
   if(deckId!==null&&(typeof deckId!=='string'||!/^[-a-f0-9]{36}$/.test(deckId)||decks.has(deckId)))throw Error('Invalid or duplicate deck shopping group.');
   if(deckId)decks.add(deckId);
   names.add(norm);ids.add(id);
   return {id,name,keys:[...new Set(g.keys)],...(deckId?{deckId,...(g.deckPaused===true?{deckPaused:true}:{})}:{})};
 });
}

export function planIntakeWanted(before,next){
 const previous=new Map(before.map(c=>[key(c),c])),changes=[];
 const reduced=next.map(c=>{
  const prior=previous.get(key(c));
  if(!prior||c.wanted<prior.wanted)return c;
  const qty=Math.min(prior.wanted,Math.max(0,c.owned-prior.owned));
  if(!qty)return c;
  changes.push({card:c,qty,before:c.wanted,after:c.wanted-qty});
  return {...c,wanted:c.wanted-qty};
 });
 return {changes,reduced};
}
const tcgProductLine='Riftbound League of Legends Trading Card Game';
export function tcgMassEntry(rows,resolvePrinting=()=>null){
 const lines=new Map();let withoutNumber=0;
 for(const c of rows){
   if(!(c.wanted>0))continue;
   const printing=resolvePrinting(c);
   const name=String(printing?.[0]??c.name).replace(/[\r\n|\[\]]+/g,' ').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
   if(!name)continue;
   const raw=String(c.number??'').trim();
   const prefix=raw.match(/^([A-Z][A-Z0-9]{1,5})[- ]+(.+)$/i);
   const set=String(printing?.[2]||c.set||prefix?.[1]||'').trim().toUpperCase();
   const tcgSet=set==='KDA'?'RXK/DA':set;
   const code=/^[A-Z0-9]{2,6}$|^RXK\/DA$/.test(tcgSet)?' ['+tcgSet+']':'';
   const num=printing?.[3]&&printing?.[4]?printing[3]+'/'+printing[4]:prefix?.[2]??raw;
   const complete=code&&/^[a-z0-9*.-]{1,14}\/[a-z0-9*.-]{1,14}$/i.test(num);
   if(!complete)withoutNumber+=c.wanted;
   const item=name+code+(complete?' '+num:'');
   lines.set(item,(lines.get(item)??0)+c.wanted);
 }
 const entries=[...lines].map(([item,qty])=>qty+' '+item);
 // Match TCGplayer's generated share links: space encoding, category label,
 // and separators. Number suffixes such as /298 are part of their identifier.
 const base='https://www.tcgplayer.com/massentry';
 const category='productline='+encodeURIComponent(tcgProductLine);
 const openUrl=base+'?'+category;
 const url=base+'?c='+entries.map(encodeURIComponent).join('||')+'&'+category;
 return {text:entries.join('\n'),url:entries.length&&url.length<=7500?url:null,openUrl,withoutNumber};
}
