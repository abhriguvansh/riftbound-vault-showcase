import {scanMarketLabel} from '/catalog-ui.mjs';
import {clean,applyScanQueue,folderOptions,folderName,folderKey,scanDraft,resizeScanBatch} from '/model.mjs';
import {scanNorm,normalizedNumber,normalizedSet,matchCards} from '/match.mjs';
import {guideCrop,liveIdentity,evaluateLive,confirmLiveCapture,scanPrintingKey,nextLiveAction,scanFinish,liveScanPass,collectorGlare,glareScanDecision,collectorStrip,battlefieldTitleStrip,scanTokenChoices,runeChoices,tokenLabel,resolvePrintingVariant,printingTitleChoices,printingVariantCrop,hasPrintingVariants} from '/live-match.mjs';
const $=id=>document.getElementById(id);
const scanPriceTiles=new WeakMap();
const el=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
let catalog,loadingCatalog,config,fileUrl='',rotation=0,recognition=null,chosen=null,reading=false,job=0,script;
let ocrWorker,pendingWorker,ocrTask=Promise.resolve();
let stream=null,cameraRun=0,timer,locked=false,lastMatch=null,blocked='',frameNumber=0,frameEpoch=0,cameraOpening=false,photoMode=false;
let matchRender=0,tokenReview=null,blockedRune='',reviewIdentity='',skippedIdentity='',retryAvoid='',lastPhoto=null;
let confirmedCapture=null;
let lastQtyGroup=null,waitingForGlare=false,glareRetries=0,glareSample;
let queue=[],savingQueue=false,queueView=false,pendingId=null,draftKey=null,draftRaw=null,storageOK=true,draftChanged=false;
const queueMsg=(s,error=false)=>{$(error?'queueError':'queueNotice').textContent=s;};
const availableFolders=()=>config.getFolders?.()??folderOptions(config.getRows());
function snapshotDraft(){
 return {queue,folder:$('queueFolder').value,newName:$('newFolder').value,scanId:pendingId};
}
function persistDraft(committed=false){
 if(!draftKey)return;
 try{
  if(localStorage.getItem(draftKey)!==draftRaw){draftChanged=true;queueMsg('This draft changed in another tab. Close this scanner and reopen it to use that draft.',true);return;}
  const raw=JSON.stringify(snapshotDraft());
  if(committed||!queue.length){localStorage.removeItem(draftKey);draftRaw=null;}
  else{localStorage.setItem(draftKey,raw);draftRaw=raw;}
 }catch{
  storageOK=false;
  queueMsg('This browser can’t keep a draft. Keep this page open until you save.',true);
 }
}
function restoreDraft(scope){
 const key=scope?'riftbound.scan.v1.'+scope:null;
 if(key!==draftKey){queue=[];pendingId=null;draftRaw=null;$('queueFolder').value='';$('newFolder').value='';}
 draftKey=key;draftChanged=false;storageOK=!!draftKey;
 if(!draftKey)return;
 try{
  const raw=localStorage.getItem(key);
  if(raw===draftRaw)return;
  draftRaw=raw;
  const d=scanDraft(raw);queue=d.queue.map(entry=>{
   if(!entry.finishChoices?.length)return entry;
   const {card,finishChoices,...rest}=entry;
   const finish=scanFinish(finishChoices).finish;
   return {...rest,card:{...card,finish},finishOptions:finishChoices,finishAssumed:true,scanGroup:rest.scanGroup??crypto.randomUUID()};
  });pendingId=d.scanId;
  renderQueue();
  const available=[...$('queueFolder').options].some(o=>o.value===d.folder);
  $('queueFolder').value=available?d.folder:'';
  $('newFolder').value=available?d.newName:'';
 }catch{storageOK=false;}
}
function checkDraft(){
 if(!draftKey||!storageOK)return true;
 try{if(localStorage.getItem(draftKey)!==draftRaw){draftChanged=true;queueMsg('Draft updated in another tab. Close this scanner and reopen it before editing.',true);fail('Draft updated in another tab. Close and reopen the scanner.');return false;}}catch{storageOK=false;}
 return true;
}
function showQueue(value){
 closeClearQueue();queueView=value;
 $('scanForm').hidden=value;$('scanControls').hidden=value;$('batchPanel').hidden=!value;$('queueControls').hidden=!value;
 $('scanTitle').textContent=value?'Review scan queue':'Scan cards';$('scanBody').scrollTop=0;
 if(value){clearQuantity();stopCamera();showMatches([]);renderQueue();$('queueHeading').focus();}
 else {$('scanTitle').focus({preventScroll:true});if(!pendingId)startCamera();}
}
async function getCatalog(){
 if(!catalog){
   if(!loadingCatalog)loadingCatalog=fetch('/catalog.json').then(r=>{if(!r.ok)throw Error('Card catalog not available.');return r.json();}).then(v=>{catalog=v;return v;}).finally(()=>loadingCatalog=null);
   return loadingCatalog;
 }
 return catalog;
}
function resetSelection(){chosen=null;$('scanSave').hidden=true;$('scanFinishLabel').hidden=true;$('scanBuyLabel').hidden=true;$('scanSave').disabled=true;}
function clearImage(){if(fileUrl)URL.revokeObjectURL(fileUrl);fileUrl='';$('scanImage').removeAttribute('src');$('scanPreview').hidden=true;}
function setStatus(s){$('scanStatus').textContent=s;}
function fail(s){$('scanError').textContent=s;}
function releaseOCR(){const w=ocrWorker;ocrWorker=null;pendingWorker=null;if(w)w.terminate().catch(()=>{});}
function loadOCRScript(){
 if(window.Tesseract)return Promise.resolve();
 if(!script)script=new Promise((ok,no)=>{
   const s=document.createElement('script');s.src='/ocr/tesseract.min.js';s.onload=ok;s.onerror=()=>{s.remove();script=null;no(Error('Text recognition could not load.'));};document.head.append(s);
 });
 return script;
}
async function getWorker(){
 if(ocrWorker)return ocrWorker;
 if(!pendingWorker)pendingWorker=(async()=>{
  await loadOCRScript();
  const w=await window.Tesseract.createWorker('eng',1,{workerPath:'/ocr/worker.min.js',corePath:location.origin+'/ocr/core.wasm.js',langPath:location.origin+'/ocr',workerBlobURL:false,logger:p=>{
   if(reading&&$('scanDialog').open&&p.status==='recognizing text')setStatus('Reading card… '+Math.round(p.progress*100)+'%');
  },errorHandler:()=>{}});
  ocrWorker=w;return w;
 })().finally(()=>pendingWorker=null);
 return pendingWorker;
}
function deadline(p,ms){
 let id;return Promise.race([p,new Promise((_,reject)=>{id=setTimeout(()=>reject(Error('Text recognition timed out. Try again or search manually.')),ms);})]).finally(()=>clearTimeout(id));
}
function findPrinting(rows,c){
 return rows.find(x=>scanNorm(x.name)===scanNorm(c.name)&&normalizedSet(x.set,catalog?.sets)===normalizedSet(c.set,catalog?.sets)&&normalizedNumber(x.number)===normalizedNumber(c.number)&&scanNorm(x.finish)===scanNorm(c.finish));
}
function existing(c,finish){
 const [name,,set,number]=c;return findPrinting(config.getRows(),{name,set,number,finish});
}
function readFrame(canvas,mode,timeout){
 const task=ocrTask.catch(()=>{}).then(async()=>{
  try{const w=await deadline(getWorker(),50000);
  await deadline(w.setParameters({tessedit_pageseg_mode:mode}),10000);
  return (await deadline(w.recognize(canvas),timeout)).data.text??'';
  }catch(e){if(!pendingWorker)releaseOCR();throw e;}
 });
 ocrTask=task;return task;
}
function refreshFinish(){
 const f=$('scanFinish').value;
 $('scanBuyLabel').hidden=true;$('scanBuy').checked=false;$('scanSave').disabled=!chosen||!f||!!pendingId;
 $('scanFinishLabel').hidden=$('finishChoice').hidden&&$('scanBuyLabel').hidden;
 refreshScanPrices();
}
function choose(c,b){chosen=c;
 $('scanDialog').querySelectorAll('.scan-match').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
 const select=$('scanFinish');select.replaceChildren(new Option('Choose the finish printed on your card',''),...c[5].map(f=>new Option(f,f)));select.value=scanFinish(c[5]).finish;
 $('finishChoice').hidden=c[5].length===1;$('scanSave').hidden=false;refreshFinish();}
function clearMatches(){
 ++matchRender;resetSelection();tokenReview=null;
 const pane=$('scanMatches'),alt=$('scanAlternatives'),toggle=$('showAlternatives');
 pane.replaceChildren();pane.removeAttribute('aria-busy');alt.replaceChildren();alt.hidden=true;toggle.hidden=true;toggle.setAttribute('aria-expanded','false');
}
export function refreshScanPrices(){
 const dialog=$('scanDialog');
 if(!dialog?.open||!config)return;
 const market=config.getMarket?.(),status=config.getMarketStatus?.();
 const entry=lastQtyGroup?queue.find(x=>x.scanGroup===lastQtyGroup):null;
 for(const tile of dialog.querySelectorAll('.scan-match')){
   const info=scanPriceTiles.get(tile);
   if(!info)continue;
   const {price,printing,preview}=info;
   const finish=preview&&entry?entry.card.finish:
     tile.getAttribute('aria-pressed')==='true'&&printing===chosen?$('scanFinish').value:scanFinish(printing[5]).finish;
   const next=scanMarketLabel(printing,finish,market,status);
   if(price.textContent!==next)price.textContent=next;
 }
}
function scanArt(url){
 if(!url)return Promise.resolve(null);
 return new Promise(resolve=>{
   const img=document.createElement('img');img.alt='';img.decoding='async';img.referrerPolicy='no-referrer';
   let done=false;
   const finish=image=>{if(done)return;done=true;clearTimeout(timer);img.onload=img.onerror=null;resolve(image);};
   const timer=setTimeout(()=>finish(null),3200);
   img.onload=async()=>{try{await img.decode?.();finish(img);}catch{finish(null);}};
   img.onerror=()=>finish(null);
   img.src=url;
 });
}
async function showMatches(results,{preview=false,token=null,onToken=null,onPick=null,card=null}={}){
 clearMatches();
 if(!results.length&&!token&&!card)return;
 const generation=matchRender;
 const list=card?[{c:card}]:token?token.choices.map(c=>({c})):results.map(m=>({c:catalog.cards[m.id],reason:m.reason}));
 const pane=$('scanMatches');
 pane.setAttribute('aria-busy','true');
 tokenReview=token;
 const render=async({c,reason})=>{
   const b=el(preview?'div':'button',''),labels=el('span','');
   if(!preview){b.type='button';if(!token&&!onPick)b.setAttribute('aria-pressed','false');}
   b.className=preview?'scan-match queued-preview':'secondary scan-match';
   labels.className='scan-match-labels';
   const line=el('span','');line.className='scan-match-title';line.append(el('strong',tokenLabel(c)));
   if(!token){
     const inferred=scanFinish(c[5]),finish=el('span',inferred.finish+(inferred.assumed?' · finish estimated':''));
     finish.className='scan-finish-chip';line.append(finish);
   }
   if(!token){
     const price=el('span','');price.className='scan-market-price';
     price.title='TCGplayer market estimate via RiftHunt, per copy';
     line.append(price);scanPriceTiles.set(b,{price,printing:c,preview});
   }
   labels.append(line,el('small',[c[2]+' '+c[3]+(c[4]?'/'+c[4]:''),reason].filter(Boolean).join(' · ')));
   if(preview){
     const actions=el('span','');actions.className='scan-result-actions';
     const toggle=el('button','');toggle.type='button';toggle.className='secondary scan-finish-toggle';toggle.hidden=true;
     const redo=el('button','Wrong card? Rescan');redo.type='button';redo.className='secondary scan-rescan';redo.onclick=()=>redoLastScan();
     actions.append(toggle,redo);labels.append(actions);
   }
   const image=await scanArt(c[6]);
   if(image){
     const thumb=el('span','');thumb.className='scan-thumb';thumb.setAttribute('aria-hidden','true');thumb.append(image);b.append(thumb);
   }else b.classList.add('text-only-match');
   b.append(labels);
   if(!preview)b.onclick=()=>{if(generation===matchRender){if(token)onToken(c,token.key);else if(onPick)onPick(c);else choose(c,b);}};
   return b;
 };
 const rows=await Promise.all(list.map(render));
 if(generation!==matchRender||!$('scanDialog').open)return;
 if(token){
   const heading=el('p',token.choices.length>1?'Choose the token with the matching reverse side.':'Tap the matching token to queue it.');
   heading.className='scan-token-heading';pane.replaceChildren(heading,...rows);
 }else pane.replaceChildren(...rows);
 if(preview)renderLiveFinish();else refreshScanPrices();
 if(generation===matchRender)pane.removeAttribute('aria-busy');
}
function search(query){
 if(!catalog||!query.trim())return [];
 const terms=scanNorm(query).split(' ').filter(Boolean), hits=[];
 catalog.cards.forEach((c,id)=>{
   const searchable=scanNorm([c[0],c[1],c[2],c[3],normalizedNumber(c[3]),catalog.sets[c[2]]].join(' ')).split(' ');
   if(terms.every(term=>searchable.some(word=>word.startsWith(term))))hits.push({id});
 });
 return hits.slice(0,14);
}
function makeCanvas(image,turn){
 const w=image.naturalWidth,h=image.naturalHeight;if(!w||!h)throw Error('This picture could not be opened.');
 const ratio=Math.min(1,1550/Math.max(w,h)),sw=Math.max(1,Math.round(w*ratio)),sh=Math.max(1,Math.round(h*ratio));
 const c=document.createElement('canvas');c.width=turn%180?sh:sw;c.height=turn%180?sw:sh;
 const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.translate(c.width/2,c.height/2);ctx.rotate(turn*Math.PI/180);ctx.drawImage(image,-sw/2,-sh/2,sw,sh);
 return c;
}
async function readPrintingVariant(source,bounds,raw,matches,active){
 const initial=resolvePrintingVariant(matches,catalog,{text:raw});
 if(initial?.match||!active())return initial;
 let reference='',badge='';
 if(initial?.readReference||(!initial&&printingTitleChoices(matches,catalog,raw).length)){
   reference=await readFrame(stripCanvas(source,printingVariantCrop(bounds,'reference'),true),'7',12000).catch(()=>'');
   if(!active())return initial;
   const check=matchCards(raw+'\n'+reference.replace(/(\d)[ \t]+(?=\*[ \t]*\/)/g,'$1'),catalog,26);
   if(!initial&&check[0]?.reason==='Collector number')matches=check;
 }
 const next=resolvePrintingVariant(matches,catalog,{text:raw,reference});
 if(next?.readBadge&&!next.match){
   badge=await readFrame(stripCanvas(source,printingVariantCrop(bounds,'badge')),'11',12000).catch(()=>'');
   if(!active())return next;
 }
 return resolvePrintingVariant(matches,catalog,{text:raw,reference,badge});
}
async function readPhoto(){
 if(!fileUrl||reading)return;
 const token=++job;reading=true;recognition=null;fail('');$('scanQuery').value='';showMatches([]);setStatus('Loading text reader… This may take a moment on the first scan.');
 $('rotateScan').disabled=$('retryScan').disabled=true;
 const still=()=>$('scanDialog').open&&token===job;
 try{
  const canvas=makeCanvas($('scanImage'),rotation);
  await getCatalog();if(!still())return;
  const first=await readFrame(canvas,'11',45000);if(!still())return;
  let raw=first,matches=matchCards(raw,catalog,26);
  let tokenChoice=scanTokenChoices(raw,catalog,matches);
  // A larger, contrast-boosted view of the legal footer helps on hard-to-read photos.
  if(!tokenChoice?.strong&&(!matches.length||matches[0].score<95)){
   const h=Math.round(canvas.height*.32),c=document.createElement('canvas');c.width=canvas.width*1.5;c.height=h*1.5;
   const ctx=c.getContext('2d');if('filter' in ctx)ctx.filter='grayscale(1) contrast(1.7)';
   ctx.drawImage(canvas,0,canvas.height-h,canvas.width,h,0,0,c.width,c.height);
   const narrow=await readFrame(stripCanvas(canvas,collectorStrip([0,0,canvas.width,canvas.height])),'11',20000);
   if(!still())return;
   raw=first+'\n'+narrow;matches=matchCards(raw,catalog,26);tokenChoice=scanTokenChoices(raw,catalog,matches);
   if(!tokenChoice?.strong&&(!matches.length||matches[0].reason!=='Collector number')){
     const second=await readFrame(c,'6',25000);
     if(!still())return;
     raw+='\n'+second;matches=matchCards(raw,catalog,26);tokenChoice=scanTokenChoices(raw,catalog,matches);
   }
  }
  if(!still())return;
  if(!tokenChoice?.strong&&canvas.width>=canvas.height*.95){
    const boardText=await readFrame(stripCanvas(canvas,battlefieldTitleStrip([0,0,canvas.width,canvas.height]),true),'7',20000);
    if(!still())return;
    const boardRaw=raw+'\n'+boardText,boardHits=matchCards(boardRaw,catalog,26);
    const boardToken=scanTokenChoices(boardText,catalog,boardHits);
    if(boardToken){tokenChoice=boardToken;raw=boardRaw;matches=boardHits;}
    else if((boardHits[0]?.score??0)>(matches[0]?.score??0)){raw=boardRaw;matches=boardHits;}
  }
  if(!tokenChoice?.strong&&(!matches.length||matches[0].score<95)){
   for(const angle of [90,-90]){
    const sideways=makeCanvas($('scanImage'),rotation+angle);
    const rotationText=await readFrame(sideways,'11',25000),rotated=matchCards(rotationText,catalog,26);
    if(!still())return;
    const rotatedToken=scanTokenChoices(rotationText,catalog,rotated);
    if((rotated[0]?.score??0)>(matches[0]?.score??0)){
      raw=rotationText;matches=rotated;
      if(rotated[0]?.reason==='Collector number'||!tokenChoice)tokenChoice=rotatedToken;
    }
    if(rotatedToken?.strong||!tokenChoice&&rotatedToken)tokenChoice=rotatedToken;
    if(tokenChoice?.strong||matches[0]?.score>=95)break;
   }
  }
  const variant=!tokenChoice&&canvas.width<canvas.height*.95
    ?await readPrintingVariant(canvas,[0,0,canvas.width,canvas.height],raw,matches,()=>still()&&!$('scanQuery').value):null;
  if(!still())return;
  const titleChoices=!variant&&!tokenChoice?printingTitleChoices(matches,catalog,raw):[];
  if(variant)matches=variant.match?[variant.match,...variant.choices.filter(c=>c.id!==variant.match.id)]:variant.choices;
  else if(titleChoices.length)matches=titleChoices;
  recognition=matches;
  if($('scanQuery').value)return;
  if(tokenChoice||matches.length)setNextScan('skip');
  if(tokenChoice){setStatus('Token detected.');void showMatches([],{token:tokenChoice,onToken:acceptToken});}
  else{
    const runes=runeChoices(matches,catalog,raw);
    if(runes.length)setNextScan('skip');
    setStatus(matches.length||runes.length?'Choose the printing that matches your photo.':'No confident match. Try rotating, retaking, or searching by name.');
    void showMatches(runes.length?runes:matches.slice(0,7));
  }
 }catch(e){if(still()){setStatus('Couldn’t read this photo.');fail(e.message||'Try a clearer photo or search by name.');}}
 finally{reading=false;$('rotateScan').disabled=$('retryScan').disabled=false;if(token!==job&&fileUrl&&$('scanDialog').open&&$('scanImage').complete)readPhoto();}
}
async function useFile(f){
 if(!f)return;
 if(f.size>28e6){fail('Choose a photo smaller than 28 MB.');return;}
 stopCamera();lastPhoto=f;photoMode=true;++job;clearImage();rotation=0;fail('');showMatches([]);recognition=null;$('scanQuery').value='';
 fileUrl=URL.createObjectURL(f);const img=$('scanImage');img.src=fileUrl;$('scanPreview').hidden=false;
 try{await img.decode();if(img.src===fileUrl)await readPhoto();}
 catch{setStatus('');fail('This image format couldn’t open. Take a new photo or choose a JPEG or PNG.');}
}
const caption=s=>{$('cameraCaption').textContent=s;};
const liveOpen=()=>$( 'scanDialog').open&&!document.hidden&&!queueView&&!pendingId;
function stopCamera(){
 confirmedCapture=null;
 ++cameraRun;clearTimeout(timer);cameraOpening=false;locked=false;lastMatch=null;waitingForGlare=false;glareRetries=0;
 for(const t of stream?.getTracks()??[])t.stop();stream=null;
 const v=$('liveVideo');v.pause();v.srcObject=null;
 $('cameraStage').hidden=true;$('cameraPrimary').hidden=false;$('startCamera').hidden=false;$('startCamera').disabled=false;$('nextScan').hidden=true;
}
function stripCanvas(source,bounds,invert=false){
 const [x,y,w,h]=bounds,c=document.createElement('canvas'),width=1060,height=Math.max(1,Math.round(width*h/w));
 c.width=width+28;c.height=height+28;
 const g=c.getContext('2d');
 g.fillStyle=invert?'#fff':'#171717';g.fillRect(0,0,c.width,c.height);
 if('filter' in g)g.filter=invert?'grayscale(1) invert(1) contrast(1.55)':'grayscale(1) contrast(1.3)';
 g.drawImage(source,x,y,w,h,14,14,width,height);
 return c;
}
function captureFrame({footer,strip,angle,wide,board}){
 const v=$('liveVideo');if(v.readyState<2||!v.videoWidth)return null;
 const box=v.getBoundingClientRect(),guide=$('cameraGuide').getBoundingClientRect();
 const boardWidth=Math.min(box.width*.96,guide.height*1.35),boardHeight=boardWidth*.718;
 const bounds=board?{left:box.left+(box.width-boardWidth)/2,top:guide.top+(guide.height-boardHeight)/2,width:boardWidth,height:boardHeight}
   :wide?{left:box.left+box.width*.035,top:box.top+box.height*.12,width:box.width*.93,height:box.height*.73}:guide;
 const crop=guideCrop(v.videoWidth,v.videoHeight,box,bounds,board?0:undefined);
 if(!crop)return null;
 const [x,y,w,h]=crop;
 if(strip||board)return {canvas:stripCanvas(v,board?battlefieldTitleStrip(crop):collectorStrip(crop,true),board),glare:false};
 const c=document.createElement('canvas');
 const width=footer?850:wide?760:590,height=Math.max(1,Math.round(width*h/w*(footer?.34:1)));
 c.width=angle?height:width;c.height=angle?width:height;
 const g=c.getContext('2d');
 if(footer&&'filter' in g)g.filter='grayscale(1) contrast(1.55)';
 if(angle){g.translate(c.width/2,c.height/2);g.rotate(angle*Math.PI/180);g.drawImage(v,x,y,w,h,-width/2,-height/2,width,height);}
 else g.drawImage(v,x,y+(footer?h*.66:0),w,h*(footer?.34:1),0,0,width,height);
 let glare=false;
 if(footer){
   try{
     glareSample??=document.createElement('canvas');glareSample.width=48;glareSample.height=12;
     const sample=glareSample.getContext('2d',{willReadFrequently:true});
     sample.drawImage(v,x+w*.045,y+h*.83,w*.57,h*.125,0,0,48,12);
     glare=collectorGlare(sample.getImageData(0,0,48,12).data,48,12);
   }catch{} // Camera analysis failure must not block OCR.
 }
 return {canvas:c,glare};
}
function scheduleFrame(run,ms){clearTimeout(timer);timer=setTimeout(()=>cameraFrame(run),ms);}
async function cameraFrame(run){
 const epoch=frameEpoch;
 const active=()=>run===cameraRun&&epoch===frameEpoch&&liveOpen()&&stream&&!locked;
 if(!active())return;
 if(quantityEditing()){scheduleFrame(run,190);return;}
 try{
  const pass=liveScanPass(frameNumber),capture=captureFrame(pass);
  if(!capture){scheduleFrame(run,110);return;}
  const quality=glareScanDecision({footer:pass.footer&&!pass.strip,glare:capture.glare,clearRetries:glareRetries,waiting:waitingForGlare});
  waitingForGlare=quality.waiting;glareRetries=quality.clearRetries;
  if(quality.delay){
    lastMatch=null;confirmedCapture=null;caption('Tilt slightly to clear glare from the number');scheduleFrame(run,quality.delay);return;
  }
  frameNumber++;await getCatalog();if(!active())return;
  const text=await readFrame(capture.canvas,pass.board?'7':pass.footer&&!pass.strip?'6':'11',22000);
  if(!active())return;
  if(quantityEditing()){scheduleFrame(run,190);return;}
  const matches=matchCards(text,catalog,26);
  const token=scanTokenChoices(text,catalog,matches,{allowTitle:!pass.footer});
  if(waitingForGlare&&matches[0]?.reason!=='Collector number'&&!token?.strong){
    lastMatch=null;confirmedCapture=null;
    caption('Tilt slightly to clear glare from the number');scheduleFrame(run,155);return;
  }
  const runes=runeChoices(matches,catalog,text);
  const observed=token?.key??(runes.length?'rune:'+catalog.cards[runes[0].id][1]:null);
  const vote=observed?{id:observed,times:lastMatch?.id===observed?lastMatch.times+1:1,ready:!!token?.strong||lastMatch?.id===observed}:evaluateLive(matches,catalog,lastMatch,{allowTitle:!pass.footer});
  if(vote.id)lastMatch={...vote,frame:frameNumber};
  else if(lastMatch&&frameNumber-lastMatch.frame>=8)lastMatch=null;
  const skipped=skippedIdentity&&(sameTokenFace(skippedIdentity,vote.id)||skippedIdentity===vote.id);
  if(skipped){caption('Skipped · point at the next card');scheduleFrame(run,220);return;}
  const confirm=(printing,credible)=> {
    const key=scanPrintingKey(printing);
    confirmedCapture=confirmLiveCapture(confirmedCapture,{key,frame:frameNumber,credible,wide:pass.wide});
    return !pass.wide&&confirmedCapture?.key===key&&confirmedCapture.count>=2;
  };
  if(token&&vote.ready&&!sameTokenFace(blocked,token.key)){
    if(token.strong&&token.choices.length===1&&scanPrintingKey(token.choices[0])!==retryAvoid&&!pass.wide){
      if(confirm(token.choices[0],true))acceptToken(token.choices[0],token.key);
      else {caption('Hold steady to verify this token');scheduleFrame(run,105);}
      return;
    }
    pauseForReview(matches,'Choose the matching token',vote.id);
    setStatus('Tap the matching token, or skip this scan.');
    void showMatches([],{token,onToken:acceptToken});return;
  }
  if(runes.length&&vote.ready&&blockedRune!==observed){
    pauseForReview(runes,'Choose the exact rune printing',vote.id);
    setStatus(runes.length===1?'Check this rune’s collector code before adding it.':'Tap the matching rune printing, or skip this scan.');
    void showMatches(runes,{onPick:acceptLivePrinting});return;
  }
  const candidateVariant=!observed?resolvePrintingVariant(matches,catalog,{text}):null;
  const variantReady=candidateVariant&&(vote.ready||matches[0].score>=105&&
    matches.filter(m=>matches[0].score-m.score<18).every(m=>candidateVariant.choices.some(c=>c.id===m.id)));
  const initialVariant=variantReady?candidateVariant:null;
  const titleChoices=!observed&&!pass.footer&&!pass.angle&&!pass.board?printingTitleChoices(matches,catalog,text):[];
  if(initialVariant||titleChoices.length){
    const sameCard=initialVariant?.choices.some(m=>scanPrintingKey(catalog.cards[m.id])===blocked)
      ||titleChoices.some(m=>scanPrintingKey(catalog.cards[m.id])===blocked);
    // The frame that supplied the candidate also supplies the close-up.
    // Never use a later camera frame to identify this candidate's markings.
    const c=capture.canvas,f=pass.footer?.34:1;
    const variant=initialVariant?.match||pass.strip||pass.angle||pass.wide||sameCard?initialVariant:
      await readPrintingVariant(c,[0,c.height-c.height/f,c.width,c.height/f],text,matches,active);
    if(!active())return;
    if(quantityEditing()){scheduleFrame(run,190);return;}
    const selected=variant?.match&&catalog.cards[variant.match.id];
    if(sameCard&&(!selected||scanPrintingKey(selected)===blocked)){
      caption('Point at the next card');scheduleFrame(run,240);return;
    }
    if(selected&&scanPrintingKey(selected)!==retryAvoid&&!pass.wide){
      if(confirm(selected,true))acceptLivePrinting(selected);
      else {caption('Hold steady to verify this printing');scheduleFrame(run,105);}
      return;
    }
    const choices=variant?.choices??titleChoices;
    const identity=vote.id||liveIdentity(catalog,choices[0]);
    if(skippedIdentity===identity){caption('Skipped · point at the next card');scheduleFrame(run,220);return;}
    pauseForReview(choices,'Choose the exact printing',identity);
    setStatus('Couldn’t confirm the printing. Match the artwork and markings, or skip this scan.');
    void showMatches(choices,{onPick:acceptLivePrinting});return;
  }
  const best=matches[0],c=catalog.cards[best?.id];
  const exact=best?.reason==='Collector number'&&best.score>=105;
  const exactTitle=best?.reason==='Card name'&&best.exactName&&!pass.footer;
  if(vote.ready&&best?.reason==='Collector number'&&scanPrintingKey(c)===blocked){frameNumber=0;lastMatch=null;confirmedCapture=null;}
  const verified=confirm(observed?null:c,!observed&&(exact||exactTitle));
  let action=observed?'wait':nextLiveAction(matches,catalog,vote,blocked,retryAvoid);
  if(action==='queue'&&!verified){
    if((exact||exactTitle)&&!pass.wide){caption('Hold steady to verify this card');scheduleFrame(run,105);return;}
    action='review';
  }
  if(action==='queue'){
    const group=enqueue(c);
    if(!group){
      locked=true;caption('Open Queue to review or save');return;
    }
    queuedLive(c,group,scanPrintingKey(c));return;
  }
  if(action==='review'){
    if(matches[0]?.exactName&&matches[0]?.reason==='Card name'&&vote.exactTimes<2&&vote.times<4){scheduleFrame(run,100);return;}
    pauseForReview(matches,'Choose the exact printing',vote.id);
    setStatus('Tap the matching card to queue it, or skip this scan.');
    void showMatches(matches.slice(0,7),{onPick:acceptLivePrinting});return;
  }
  caption((observed===blocked||scanPrintingKey(catalog.cards[matches[0]?.id])===blocked)&&blocked?'Point at the next card':'Hold steady with the number inside the frame');
  scheduleFrame(run,blocked?270:190);
 }catch(e){if(active()){stopCamera();setStatus('Live scanning paused.');fail(e.message||'Try the camera again or use a photo.');}}
}
async function startCamera(){
 if(cameraOpening||stream||!liveOpen())return;
 if(!navigator.mediaDevices?.getUserMedia){fail('Live camera isn’t available here. Open the Vault in Safari, or use a photo.');return;}
 photoMode=false;lastPhoto=null;++job;clearImage();clearQuantity();fail('');showMatches([]);$('scanQuery').value='';
 const run=++cameraRun;cameraOpening=true;$('startCamera').disabled=true;setStatus('Allow camera access to start scanning.');
 try{
  const camera=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
  if(run!==cameraRun||!liveOpen()){camera.getTracks().forEach(t=>t.stop());return;}
  stream=camera;const video=$('liveVideo');
  // Load the catalog and on-device reader while the video is starting.
  const reader=Promise.all([getCatalog(),deadline(getWorker(),50000)]);
  reader.catch(()=>{});
  video.muted=true;video.playsInline=true;$('cameraStage').hidden=false;video.srcObject=camera;
  await deadline(video.play(),12000);
  if(run!==cameraRun||!liveOpen())return;
  $('startCamera').hidden=true;$('cameraPrimary').hidden=true;
  $('cameraGuide').classList.remove('locked');caption('Position the whole card inside the frame');
  setStatus('Starting the on-device text reader…');
  const track=camera.getVideoTracks()[0];
  track?.addEventListener('ended',()=>{if(run===cameraRun){stopCamera();setStatus('Camera stopped. Tap Open camera to resume.');}});
  await reader;
  if(run!==cameraRun||!liveOpen()||locked)return;
  setStatus('Hold the card upright, with the name and number visible.');frameNumber=0;scheduleFrame(run,55);
 }catch(e){
  if(run!==cameraRun||!liveOpen())return;
  stopCamera();setStatus('Live camera did not start.');
  fail(e?.name==='NotAllowedError'?'Allow access in Safari’s website camera settings, or use a photo.':e?.name==='NotFoundError'?'No camera found. You can use a photo or search by name.':e.message||'Try again in Safari or use a photo.');
 }finally{if(run===cameraRun){cameraOpening=false;$('startCamera').disabled=false;}}
}
function sameTokenFace(a,b){
 return a===b || (a.startsWith('token:')&&b.startsWith('token:')&&a.split(':').at(-1)===b.split(':').at(-1));
}
function setNextScan(mode=''){
 const button=$('nextScan');
 button.dataset.mode=mode;button.hidden=!mode;
 button.textContent=mode==='token'?'Scan another token':mode==='printing'?'Scan another printing':mode==='search'?'Back to camera':'Skip this scan';
}
function pauseForReview(matches,label,identity){
 confirmedCapture=null;clearQuantity();locked=true;recognition=matches;reviewIdentity=identity;
 $('cameraGuide').classList.add('locked');caption(label);
 setNextScan('skip');
}
function acceptLivePrinting(c){
 const group=enqueue(c);if(!group)return;
 queuedLive(c,group,scanPrintingKey(c));
}
function queuedLive(c,group,key){
 confirmedCapture=null;
 retryAvoid='';reviewIdentity='';skippedIdentity='';
 blocked=key;blockedRune=/ rune$/i.test(c[1])?'rune:'+c[1]:'';frameNumber=0;lastMatch=null;recognition=null;waitingForGlare=false;glareRetries=0;
 locked=queue.length>=200;$('cameraGuide').classList.add('locked');
 caption(locked?'Queue full · save before scanning more':'Queued · point at the next card');
 const token=key.startsWith('token:');
 setStatus('Added to the queue.');
 setNextScan(locked?'':token?'token':hasPrintingVariants(catalog,c)?'printing':'');
 void showMatches([],{preview:true,card:c});
 showQuantity(group);
 if(!locked)scheduleFrame(cameraRun,200);
}
function acceptToken(c,key){
 const group=enqueue(c);if(!group)return;
 if(stream&&!photoMode){queuedLive(c,group,key);}
 else{
   ++job;clearImage();recognition=null;$('scanQuery').value='';setNextScan();
   void showMatches([],{preview:true,card:c});showQuantity(group);
   setStatus('Queued '+c[0]+'. Scan another card or save the queue.');
 }
}
function resumeScan({skip=false,notice='Ready for the next card.'}={}){
 if(skip){skippedIdentity=reviewIdentity;reviewIdentity='';}
 if(!stream){
   ++job;clearImage();lastPhoto=null;recognition=null;$('scanQuery').value='';showMatches([]);clearQuantity();setNextScan();
   fail('');setStatus(skip?'Scan skipped. Use another photo or open the camera.':notice);return;
 }
 ++frameEpoch;confirmedCapture=null;lastMatch=null;locked=false;recognition=null;frameNumber=0;waitingForGlare=false;glareRetries=0;
 $('scanQuery').value='';showMatches([]);fail('');$('cameraGuide').classList.remove('locked');
 caption('Point the camera at the next card');setStatus(notice);
 clearQuantity();setNextScan();scheduleFrame(cameraRun,95);
}
function redoLastScan(){
 if(!lastQtyGroup||pendingId||savingQueue||!checkDraft())return;
 const entry=queue.find(x=>x.scanGroup===lastQtyGroup);
 if(!entry)return;
 // Undo only this scan, including Copies adjustments. Leave any earlier
 // scans of the same printing and the saved collection untouched.
 queue=queue.filter(x=>x.scanGroup!==lastQtyGroup);
 persistDraft();renderQueue();
 const key=entry.card.name+'|'+entry.card.set+'|'+entry.card.number;
 retryAvoid=key;blocked='';blockedRune='';skippedIdentity='';
 if(stream&&!photoMode){resumeScan({notice:'Removed from the queue. Hold the card steady to scan it again.'});return;}
 const photo=lastPhoto;
 resumeScan({notice:'Removed from the queue. Take another photo or open the camera.'});
 if(photo)void useFile(photo);
}
function enqueue(c,finish=null,reduce=null){
 if(savingQueue||pendingId||!checkDraft())return false;
 if(queue.length>=200){fail('Save the current queue before scanning more than 200 copies.');return false;}
 fail('');
 const [name,,set,number,,finishes]=c;
 const inferred=scanFinish(finishes),assumed=!finish&&inferred.assumed;
 finish=finish??inferred.finish;
 const scanGroup=crypto.randomUUID();
 queue.push({card:clean({name,set,number,finish}),reduce:reduce??!!existing(c,finish)?.wanted,scanGroup,
  ...(finishes.length>1?{finishOptions:finishes,finishAssumed:assumed}:{})});
 persistDraft();renderQueue();return scanGroup;
}
const quantityEditing=()=>!!lastQtyGroup&&document.activeElement===$('lastScanQty');
const currentQty=()=>lastQtyGroup?queue.filter(x=>x.scanGroup===lastQtyGroup).length:0;
function clearQuantity(){lastQtyGroup=null;$('scanQuantity').hidden=true;}
function showQuantity(group){
 lastQtyGroup=group;$('scanQuantity').hidden=false;renderQuantity();renderLiveFinish();
}
function renderQuantity(keepInput=false){
 const count=currentQty(),input=$('lastScanQty');
 if(!count){clearQuantity();return;}
 const name=queue.find(x=>x.scanGroup===lastQtyGroup).card.name;
 if(!keepInput)input.value=count;
 input.max=200-queue.length+count;
 input.setAttribute('aria-label','Copies of '+name);
 $('scanQtyMinus').disabled=count<=1;
 $('scanQtyPlus').disabled=queue.length>=200;
}
function setQuantity(value,keepInput=false){
 if(!lastQtyGroup||pendingId||savingQueue||!checkDraft())return;
 const revised=resizeScanBatch(queue,lastQtyGroup,value);
 if(!revised){if(!keepInput)renderQuantity();return;}
 queue=revised;persistDraft();renderQueue();renderQuantity(keepInput);renderLiveFinish();
 if(stream&&!recognition&&queue.length<200&&locked){locked=false;scheduleFrame(cameraRun,95);}
 if(queue.length>=200)caption('Queue full · save before scanning more');
}
function setGroupFinish(indices,finish){
 const first=queue[indices[0]];
 if(!first||savingQueue||pendingId||!checkDraft())return;
 // Allow an explicit correction in the scanner even if the catalog lists
 // one finish. Never collapse special treatments into ordinary foil.
 const basic=['Standard','Foil'];
 const options=first.finishOptions??(basic.includes(first.card.finish)?basic:[]);
 if(!options.includes(finish)||finish===first.card.finish)return;
 const card=clean({...first.card,finish}),reduce=!!findPrinting(config.getRows(),card)?.wanted;
 for(const index of indices)queue[index]={...queue[index],card,reduce,finishOptions:options,finishAssumed:false};
 persistDraft();renderQueue();renderLiveFinish();
}
function renderLiveFinish(){
 const chip=$('scanMatches').querySelector('.queued-preview .scan-finish-chip');
 const indices=queue.flatMap((x,i)=>x.scanGroup===lastQtyGroup?[i]:[]);
 const entry=queue[indices[0]];
 refreshScanPrices();
 if(!chip||!entry)return;
 chip.textContent=entry.card.finish+(entry.finishAssumed?' · finish estimated':'');
 const toggle=$('scanMatches').querySelector('.queued-preview .scan-finish-toggle');
 if(toggle){
   const options=entry.finishOptions??(['Standard','Foil'].includes(entry.card.finish)?['Standard','Foil']:[]);
   const next=options.length>1?options[(options.indexOf(entry.card.finish)+1)%options.length]:null;
   toggle.hidden=!next;
   if(next){toggle.textContent='Switch to '+next;toggle.onclick=()=>setGroupFinish(indices,next);}
 }
}
function closeClearQueue(){
 $('clearQueueConfirm').hidden=true;$('clearQueue').setAttribute('aria-expanded','false');
}
function startClearQueue(){
 if(!queue.length||savingQueue||pendingId||draftChanged||!checkDraft())return;
 const count=queue.length;
 $('clearQueueMessage').textContent='Discard '+count+' unsaved '+(count===1?'copy':'copies')+'? Your collection won’t change.';
 $('clearQueueConfirm').hidden=false;$('clearQueue').setAttribute('aria-expanded','true');$('cancelClearQueue').focus();
}
function clearScanQueue(){
 if($('clearQueueConfirm').hidden||!queue.length||savingQueue||pendingId||draftChanged||!checkDraft())return;
 // Don't discard the visible queue until its persisted draft is also gone.
 try{
   if(draftKey&&(storageOK||draftRaw!==null)){
     if(localStorage.getItem(draftKey)!==draftRaw){
       draftChanged=true;closeClearQueue();renderQueue();
       queueMsg('The queue changed in another tab. Reopen the scanner before clearing it.',true);return;
     }
     localStorage.removeItem(draftKey);
   }
 }catch{
   queueMsg('Couldn’t clear the saved draft. Your scan queue is still here.',true);return;
 }
 queue=[];draftRaw=null;clearQuantity();closeClearQueue();
 queueMsg('',true);queueMsg('Scan queue cleared.');renderQueue();$('queueHeading').focus();
}
function renderQueue(){
 $('jumpQueue').textContent='Queue · '+queue.length;$('queueCount').textContent=queue.length;
 if(!queueView)return;
 $('clearQueue').hidden=!queue.length;
 $('clearQueue').disabled=savingQueue||!!pendingId||draftChanged;
 if($('clearQueue').disabled||!queue.length)closeClearQueue();
 const unresolved=queue.filter(q=>q.finishChoices?.length).length;
 $('queueEmpty').hidden=!!queue.length;$('saveQueue').disabled=!queue.length||savingQueue||draftChanged||!!unresolved;$('backToScan').disabled=!!pendingId||savingQueue;
 $('queueFinishNotice').hidden=!unresolved;
 $('queueFinishNotice').textContent=unresolved?'Choose the finish for '+unresolved+' '+(unresolved===1?'copy':'copies')+' before saving.':'';
 $('saveQueue').textContent=savingQueue?'Saving…':pendingId?'Retry save':queue.length?'Save '+queue.length+' '+(queue.length===1?'copy':'copies'):'Save queue';
 const list=$('queueList');list.replaceChildren();
 const grouped=new Map();
 queue.forEach(({card,reduce,finishChoices,finishOptions,finishAssumed,scanGroup},i)=>{
   const label=[card.name,card.set+' '+card.number,card.finish].filter(Boolean).join(' · ');
   const groupKey=(finishChoices?.length||finishOptions?.length)?label+' · '+(scanGroup??i):label;
   const group=grouped.get(groupKey)??{label,indices:[],choices:finishChoices??finishOptions,selected:card.finish,assumed:finishAssumed};
   group.indices.push(i);grouped.set(groupKey,group);
 });
 for(const {label,indices,choices,selected,assumed} of grouped.values()){
   const row=el('div','');row.className='queued';const remove=el('button','Remove 1');remove.type='button';remove.className='secondary';
   remove.disabled=savingQueue||!!pendingId||draftChanged;remove.setAttribute('aria-label','Remove one copy of '+label);
   remove.onclick=()=>{if(!checkDraft())return;queue.splice(indices.at(-1),1);closeClearQueue();renderQueue();persistDraft();};
   row.append(el('span',indices.length+' × '+label+(assumed?' (finish estimated)':'')));
   if(choices?.length){
      const finish=document.createElement('select');
      finish.setAttribute('aria-label','Finish for '+label);finish.disabled=savingQueue||!!pendingId||draftChanged;
      finish.replaceChildren(...(selected?[]:[new Option('Choose finish','')]),...choices.map(f=>new Option(f,f)));
      finish.value=selected;
      finish.onchange=()=>{
        const f=finish.value;if(!choices.includes(f)||!checkDraft())return;
        if(selected){setGroupFinish(indices,f);return;}
        const card=clean({...queue[indices[0]].card,finish:f});
        const reduce=!!findPrinting(config.getRows(),card)?.wanted;
        for(const index of indices)queue[index]={card,reduce,scanGroup:queue[index].scanGroup};
        persistDraft();renderQueue();
      };
      row.classList.add('queued-unresolved');row.append(finish);
   }
   row.append(remove);list.append(row);
 }
 const select=$('queueFolder'),prev=select.value;
 select.replaceChildren(new Option('Unfiled',''),...availableFolders().map(n=>new Option(n,'f:'+n)),new Option('New folder…','new'));
 select.value=[...select.options].some(o=>o.value===prev)?prev:'';
 $('newFolderLabel').hidden=select.value!=='new';select.disabled=!!pendingId||savingQueue;$('newFolder').disabled=!!pendingId||savingQueue;
}
async function saveQueue(){
 if(savingQueue||!queue.length||queue.some(x=>x.finishChoices?.length)||!checkDraft())return;
 const select=$('queueFolder').value;
 let name=select==='new'?folderName($('newFolder').value):select.startsWith('f:')?select.slice(2):'';
 if(select==='new'&&(!name||name==='*'||folderKey(name)==='unfiled')){queueMsg('Enter a folder name other than “Unfiled” or “*”.',true);$('newFolder').focus();return;}
 name=availableFolders().find(n=>folderKey(n)===folderKey(name))??name;
 savingQueue=true;renderQueue();queueMsg('',true);queueMsg('');
 const amount=queue.length,s='Saved '+amount+' '+(amount===1?'copy':'copies')+' to '+(name||'Unfiled')+'.';
 const finish=()=>{
  persistDraft(true);queue=[];pendingId=null;stopCamera();showMatches([]);
  $('newFolder').value='';renderQueue();$('queueFolder').value=name?'f:'+availableFolders().find(f=>folderKey(f)===folderKey(name)):'';
  $('newFolderLabel').hidden=true;$('refreshQueue').hidden=true;queueMsg(s);setStatus(s);
 };
 try{
  if(pendingId){
   const latest=await config.refresh(pendingId);
   if(!latest)throw Error($('status').textContent);
   if(latest.confirmed){finish();return;}
  }
  await getCatalog();
  const next=applyScanQueue(config.getRows(),queue.map(entry=>({...entry,reduce:false})),name,findPrinting);
  const updated=config.reviewIntake?await config.reviewIntake(next):next;if(!updated)return;
  if(!pendingId){pendingId=crypto.randomUUID();persistDraft();}
  if(draftChanged)throw Error('The draft changed in another tab. Close and reopen the scanner.');
  if(await config.save(updated,s,pendingId)){finish();return;}
  if(config.lastSaveStatus?.()===400){pendingId=null;persistDraft();}
  throw Error($('status').textContent);
 }catch(e){
  queueMsg(e.message+' Your scan queue is still here.',true);
  if(e.message.includes('another tab or device'))$('refreshQueue').hidden=false;
 }finally{savingQueue=false;renderQueue();}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(stream||cameraOpening)){stopCamera();if($('scanDialog').open)setStatus('Camera paused. Tap Open camera to continue.');}});
window.addEventListener('pagehide',stopCamera);
export async function openScanner(cfg){
 config=cfg;const dialog=$('scanDialog');
 if(dialog.open)return;
 clearImage();resetSelection();$('scanForm').reset();showMatches([]);recognition=null;fail('');setStatus('');queueMsg('');queueMsg('',true);
 clearQuantity();restoreDraft(cfg.scope);blocked='';blockedRune='';skippedIdentity='';reviewIdentity='';retryAvoid='';lastPhoto=null;setNextScan();dialog.showModal();renderQueue();photoMode=false;
 $('startCamera').onclick=startCamera;
 $('nextScan').onclick=()=>{
   const mode=$('nextScan').dataset.mode;
   if(mode==='token'||mode==='printing'){blocked='';skippedIdentity='';}
   resumeScan({skip:mode==='skip',notice:mode==='skip'?'Scan skipped. Point at the next card.':'Ready for the next card.'});
 };
 $('scanQtyMinus').onclick=()=>setQuantity(currentQty()-1);
 $('scanQtyPlus').onclick=()=>setQuantity(currentQty()+1);
 $('lastScanQty').oninput=e=>{if(e.target.value)setQuantity(Number(e.target.value),true);};
 $('lastScanQty').onblur=()=>{if(lastQtyGroup)renderQuantity();};
 $('lastScanQty').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.target.blur();}};
 $('scanFile').onchange=e=>useFile(e.target.files[0]);
 $('rotateScan').onclick=()=>{rotation=(rotation+90)%360;readPhoto();};$('retryScan').onclick=readPhoto;
 $('scanQuery').oninput=async e=>{
  const q=e.target.value;
  clearMatches();
  if(q&&stream){clearQuantity();++frameEpoch;locked=true;clearTimeout(timer);setNextScan('search');caption('Search open. Tap Back to camera to resume live scanning.');}
  try{await getCatalog();if(q!==e.target.value||!dialog.open)return;const suggestions=q.trim()?search(q):recognition??[];showMatches(suggestions);
   if(q.trim())setStatus(suggestions.length?'Choose a result below.':'No catalog results. Try a shorter name.');
   else if(recognition)setStatus(recognition.length?'Choose the printing that matches.':'No confident match.');
  }catch(err){fail(err.message);}
 };
 $('scanFinish').onchange=refreshFinish;
 $('queueFolder').onchange=()=>{if(!checkDraft())return;$('newFolderLabel').hidden=$('queueFolder').value!=='new';persistDraft();};
 $('newFolder').oninput=()=>{if(checkDraft())persistDraft();};
 $('backToScan').onclick=()=>showQueue(false);
 $('saveQueue').onclick=saveQueue;
 $('jumpQueue').onclick=()=>showQueue(true);
 $('clearQueue').onclick=startClearQueue;
 $('cancelClearQueue').onclick=()=>{closeClearQueue();$('clearQueue').focus();};
 $('confirmClearQueue').onclick=clearScanQueue;
 $('refreshQueue').onclick=async()=>{const latest=await config.refresh();if(!latest){queueMsg($('status').textContent,true);return;}$('refreshQueue').hidden=true;renderQueue();queueMsg('Vault refreshed. Tap Retry save.');};
 dialog.onclose=()=>{closeClearQueue();stopCamera();++job;clearImage();clearMatches();};
 $('scanForm').onsubmit=e=>{
   e.preventDefault();const finish=$('scanFinish').value;if(!chosen||!finish||savingQueue||pendingId||!checkDraft())return;
   const name=chosen[0],added=chosen;
   const group=enqueue(added,finish,!$('scanBuyLabel').hidden&&$('scanBuy').checked);if(!group)return;
   if(stream&&!photoMode){
     ++frameEpoch;$('scanQuery').value='';
     queuedLive(added,group,scanPrintingKey(added));
   }else{
     ++job;clearImage();recognition=null;$('scanQuery').value='';setNextScan();
     void showMatches([],{preview:true,card:added});showQuantity(group);
     setStatus('Queued '+name+'. Scan another card or save the queue.');
   }
 };
 if(queue.length){showQueue(true);queueMsg(pendingId?'An earlier save needs checking. Tap Retry save; it won’t add duplicates.':storageOK?'Scan draft restored on this device.':'Queue held in this tab. Save before closing the page.');}
 else showQueue(false);
}
