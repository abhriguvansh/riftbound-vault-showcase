import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyScanQueue,clean,exportCSV,folderCount,folderOptions,importCSV,mergeCSV,scanDraft} from './model.mjs';
import {guideCrop,evaluateLive,confirmLiveCapture,liveIdentity,nextLiveAction,scanPrintingKey,scanFinish,liveScanPass} from './live-match.mjs';
import {matchCards} from './match.mjs';
const c=clean({name:'Vi, Peacekeeper',set:'UNL',number:'176',finish:'Foil',owned:3,wanted:1});
const orig=[c],scan={card:c,reduce:true};
const rows=applyScanQueue(orig,[scan,scan],'Trades');
assert.deepEqual(rows[0].folders,[{name:'Trades',qty:2}]);
assert.equal(rows[0].owned,5);
assert.equal(rows[0].wanted,0);
assert.equal(orig[0].owned,3);
assert.equal(folderCount(rows[0],''),3);
assert.equal(folderCount(rows[0],'trades'),2);
const revised=applyScanQueue(rows,[scan],' trades ');
assert.deepEqual(revised[0].folders,[{name:'Trades',qty:3}]);
assert.deepEqual(folderOptions(revised),['Trades']);
assert.deepEqual(importCSV(exportCSV(revised),'backup').rows,revised);
assert.throws(()=>mergeCSV(revised,[clean({...c,name:'Long Sword'})],'owned','replace'));
assert.throws(()=>clean({...c,owned:1,folders:[{name:'Trades',qty:2}]}));
const l=clean({...c,finish:'Standard'});
assert.equal(applyScanQueue(rows,[{card:l,reduce:false}],'Trades').length,2);
const box={left:0,top:0,width:320,height:400},guide={left:50,top:40,width:220,height:308};
assert.deepEqual(guideCrop(720,1280,box,guide,0).map(n=>Math.round(n*10)/10),[112.5,280,495,693]);
// Portrait viewfinder: the card guide still maps to the covered source, including its footer.
const phoneBox={left:14,top:78,width:362,height:446},phoneGuide={left:70,top:118,width:250,height:349};
const crop=guideCrop(1080,1920,phoneBox,phoneGuide);
assert.ok(crop[0]>0&&crop[1]>0&&crop[0]+crop[2]<1080&&crop[1]+crop[3]<1920);
assert.ok(Math.abs(crop[2]/crop[3]-(250+32.5)/(349+32.5))<.001);
const catalog=JSON.parse(readFileSync('src/catalog.json'));
const ocr=matchCards('UNL + 176/219',catalog),hit=evaluateLive(ocr,catalog);
assert.equal(catalog.cards[ocr[0].id][1],'Vi, Peacekeeper');
assert.equal(hit.ready,true);
assert.equal(liveIdentity(catalog,ocr[0]),hit.id);
assert.equal(evaluateLive([],catalog,hit).ready,false);
const tiny={cards:[['Vi','Vi','UNL','1'],['Jinx','Jinx','UNL','2']]};
const weak=[{id:0,score:58,reason:'Card name'}];
const first=evaluateLive(weak,tiny);assert.equal(first.ready,false);assert.equal(evaluateLive(weak,tiny,first).ready,true);
assert.equal(evaluateLive([{id:0,score:115,reason:'Collector number'},{id:1,score:111}],tiny).ready,false);
console.log('PASS: live frame crop, match gating, batch saves, folder totals, buy list, and backup round trip.');

const alternate={cards:[['A','A','UNL','176'],['A (Alternate Art)','A','UNL','176A'],['B','B','UNL','177']]};
const votes=[{id:0,score:140,reason:'Collector number'},{id:2,score:60}];
const voted=evaluateLive(votes,alternate);
assert.equal(nextLiveAction(votes,alternate,voted,''),'queue');
assert.equal(nextLiveAction(votes,alternate,voted,scanPrintingKey(alternate.cards[0])),'wait');
const next=[{id:2,score:140,reason:'Collector number'}];
assert.equal(nextLiveAction(next,alternate,evaluateLive(next,alternate),scanPrintingKey(alternate.cards[0])),'queue');
assert.equal(nextLiveAction(votes,alternate,voted,''),'queue');
assert.equal(nextLiveAction([votes[0],{id:1,score:133}],alternate,voted,''),'review');
const raw={queue:[{card:{name:'Fate Weaver',set:'UNL',number:'064',finish:''},reduce:false,finishChoices:['Standard','Foil']},{card:{name:'Falling Star',set:'OGN',number:'029',finish:'Foil'},reduce:false}],folder:'',newName:''};
const savedDraft=scanDraft(JSON.stringify(raw));
assert.equal(savedDraft.queue.length,2);
assert.equal(savedDraft.queue[0].card.finish,'');
assert.throws(()=>applyScanQueue([],savedDraft.queue,''),/Choose the finish/);
const selected={card:{...savedDraft.queue[0].card,finish:'Standard'},reduce:false};
const reviewed=applyScanQueue([],[selected,savedDraft.queue[1]],'Today');
assert.deepEqual(reviewed.map(x=>[x.name,x.owned,x.finish]),[['Fate Weaver',1,'Standard'],['Falling Star',1,'Foil']]);
console.log('PASS: automatic queue decisions, duplicate prevention, preserved draft and finish review.');
const {resizeScanBatch}=await import('./model.mjs');
const id='db123456-1234-4321-1234-123456789012';
const runes={...savedDraft.queue[0],scanGroup:id};
const six=resizeScanBatch([runes,savedDraft.queue[1]],id,6);
assert.equal(six.length,7);
assert.equal(scanDraft(JSON.stringify({queue:six})).queue.filter(x=>x.scanGroup===id).length,6);
assert.equal(resizeScanBatch(six,id,2).length,3);
assert.equal(resizeScanBatch(six,id,0),null);
assert.equal(resizeScanBatch(six,id,200),null);
assert.equal(six[6],savedDraft.queue[1]);
console.log('PASS: batch quantity, total limit, order, and persisted group.');

assert.deepEqual(scanFinish(['Foil signature']),{finish:'Foil signature',assumed:false});
assert.deepEqual(scanFinish(['Standard','Foil']),{finish:'Standard',assumed:true});
assert.equal(liveScanPass(0).footer,true);
assert.equal(liveScanPass(1).strip,true);
assert.deepEqual([3,4].map(i=>liveScanPass(i).angle),[90,-90]);
assert.equal(liveScanPass(5).wide,true);
const marked=matchCards('OGN 299*/298',catalog);
assert.match(catalog.cards[marked[0].id][0],/Signature/);
const seeded=scanDraft(JSON.stringify({queue:[{card:{name:'Fate Weaver',set:'UNL',number:'064',finish:'Standard'},finishOptions:['Standard','Foil'],finishAssumed:true}]}));
assert.equal(seeded.queue[0].finishAssumed,true);
assert.doesNotThrow(()=>applyScanQueue([],seeded.queue,''));
console.log('PASS: catalog finish defaults, signature collector IDs, optional overrides and both rotation passes.');

const {collectorGlare,glareScanDecision}=await import('./live-match.mjs');
const strip=(size,paint)=>Uint8Array.from({length:size*4},(_,i)=>i%4===3?255:paint(Math.floor(i/4)%48,Math.floor(i/192))[i%4]);
const dark=(x,y)=>[34,56,69];
assert.equal(collectorGlare(strip(576,dark),48,12),false);
assert.equal(collectorGlare(strip(576,(x,y)=>y===6&&x>5?[249,249,249]:dark(x,y)),48,12),false);
assert.equal(collectorGlare(strip(576,(x,y)=>x>10&&x<33&&y>1&&y<10?[249,246,244]:dark(x,y)),48,12),true);
assert.equal(collectorGlare(strip(576,(x,y)=>x>10&&x<33&&y>1&&y<10?[255,190,53]:dark(x,y)),48,12),false);
assert.equal(collectorGlare(strip(576,()=>[254,254,254]),48,12),false);
assert.deepEqual(glareScanDecision({footer:true,glare:true,clearRetries:0,waiting:false}),{waiting:true,clearRetries:1,delay:115});
assert.deepEqual(glareScanDecision({footer:true,glare:true,clearRetries:2,waiting:true}),{waiting:true,clearRetries:2,delay:0});
assert.deepEqual(glareScanDecision({footer:false,glare:false,clearRetries:2,waiting:true}),{waiting:true,clearRetries:2,delay:0});
assert.deepEqual(glareScanDecision({footer:true,glare:false,clearRetries:2,waiting:true}),{waiting:false,clearRetries:0,delay:0});
console.log('PASS: collector-strip glare, bright text tolerance, bounded retry, and recovery.');

const {scanTokenChoices,runeChoices}=await import('./live-match.mjs');
for(const [text,want] of [
 ['UNL R01C','UNL-R01C'],['UNL+R O3B','UNL-R03B'],['SFD R 06','SFD-R06'],
 ['VENR04','VEN-R04'],['RAD · R05B','RAD-R05B'],['OGN 089/298','OGN-089'],
 ['R03\nEN · UNL','UNL-R03']
]){
  const hits=matchCards(text,catalog,26),r=catalog.cards[hits[0]?.id];
  assert.equal(r?.slice(2,4).join('-'),want,text);
  const vote=evaluateLive(hits,catalog);
  assert.equal(nextLiveAction(hits,catalog,vote,''),'queue',text);
}
const nameOnly=matchCards('Mind Rune',catalog,26);
assert.ok(runeChoices(nameOnly,catalog).length>=6);
assert.ok(runeChoices(nameOnly,catalog).every(m=>catalog.cards[m.id][1]==='Mind Rune'));
assert.equal(evaluateLive(nameOnly,catalog).ready,false);
assert.equal(nextLiveAction(weak,tiny,evaluateLive(weak,tiny,first),''),'review');
const clash=matchCards('Falling Star\nOGN 004/298',catalog,26);
assert.equal(nextLiveAction(clash,catalog,evaluateLive(clash,catalog),''),'review');
const token=text=>scanTokenChoices(text,catalog,matchCards(text,catalog,26));
assert.deepEqual(token('Bird\nRAD T01').choices.map(c=>c[0]),['Bird // Bomb','Bird // Buff','Bird // Recruit']);
assert.ok(token('Recruit').choices.some(c=>c[0]==='Bird // Recruit'));
assert.ok(token('Recruit').choices.some(c=>c[0]==='Buff // Recruit'));
assert.ok(token('Recruit\nRAD').choices.every(c=>c[2]==='RAD'&&c[0].includes(' // ')));
assert.deepEqual(token('Recruit\nBuff\nRAD').choices.map(c=>c[0]),['Buff // Recruit']);
for(const text of ['VEN T01\nEmpowered','VEN T04\nRecruit']){
 const pick=token(text);
 assert.ok(pick.choices.length>1);
 const [name,,set,number,,finishes]=pick.choices.find(c=>c[0]==='Empowered // Recruit');
 assert.equal(number,'T01');
 const rows=applyScanQueue([], [{card:clean({name,set,number,finish:scanFinish(finishes).finish})}], '');
 assert.equal(rows[0].name,name);
 assert.equal(rows[0].owned,1);
}
assert.equal(token('OGS 015/024\nRecruit'),null);
assert.equal(token('Recruit the Vanguard'),null);
console.log('PASS: rune collector formats, no automatic name-only guesses, token sides and canonical queue records.');

assert.deepEqual(token('RAD T07').choices.map(c=>c[0]),['Bird // Recruit','Buff // Recruit','Empowered // Recruit','Mech // Recruit']);
assert.deepEqual(token('VEN T04').choices.map(c=>c[0]),['Empowered // Recruit','Mech // Recruit']);
assert.deepEqual(token('OGN 272/298').choices.map(c=>c[0]),['Recruit (NX)']);
assert.ok(token('UNL T04').choices.some(c=>c[0]==='Buff // Bird'));

// Regression: the OCR engine can put the highlighted Empowered keyword on
// its own line, even when it cannot read Brutal Hunter's collector strip.
for(const sample of [
 'Brutal Hunter\nEmpower 3\nEmpowered\nI have +2 might and Ganking.',
 'Empower 3\nEmpowered\nI have +2 might and Ganking.',
 'Empowered\nI have +2 might and Ganking.',
 'Empowered\nBrutal Hunter',
 'VEN 070/166\nEmpowered'
])assert.equal(token(sample),null,sample);
assert.equal(scanTokenChoices('Empowered',catalog,[],{allowTitle:false}),null);
assert.equal(scanTokenChoices('Recruit',catalog,[],{allowTitle:false}),null);
assert.equal(scanTokenChoices('RAD T07',catalog,[],{allowTitle:false}).choices.length,4);
assert.equal(token('Empowered\nVEN T01').choices.length,4);
assert.ok(token('Recruit\nThe next recruit cannot attack this turn.').choices.some(c=>c[0]==='Bird // Recruit'));
const hunter=matchCards('Brutal Hunter\nVEN 070/166\nEmpowered',catalog,26);
assert.equal(catalog.cards[hunter[0].id][0],'Brutal Hunter');
assert.equal(nextLiveAction(hunter,catalog,evaluateLive(hunter,catalog),''),'queue');
console.log('PASS: Brutal Hunter rules text is not a token, while actual token faces still enter review.');

const cleanHunter=matchCards('Brutal Hunter',catalog,26);
const firstHunter=evaluateLive(cleanHunter,catalog);
assert.equal(nextLiveAction(cleanHunter,catalog,firstHunter,''),'wait');
const secondHunter=evaluateLive(cleanHunter,catalog,firstHunter);
assert.equal(nextLiveAction(cleanHunter,catalog,secondHunter,''),'queue');
const hunterKey=scanPrintingKey(catalog.cards[cleanHunter[0].id]);
assert.equal(nextLiveAction(cleanHunter,catalog,secondHunter,'',hunterKey),'review');
assert.equal(nextLiveAction(hunter,catalog,evaluateLive(hunter,catalog),'',hunterKey),'review');
assert.equal(nextLiveAction(cleanHunter,catalog,evaluateLive(cleanHunter,catalog,firstHunter,{allowTitle:false}),''),'review');
const viTitle=matchCards('Vi, Peacekeeper',catalog,26);
assert.equal(nextLiveAction(viTitle,catalog,evaluateLive(viTitle,catalog,evaluateLive(viTitle,catalog)),''),'review');
console.log('PASS: unique repeated title queues, alternate printings review, and a rejected match cannot auto-queue again.');
const {collectorStrip}=await import('./live-match.mjs');
// OCR text produced by Tesseract on publisher's Vendetta base rune artwork.
const vendettaOrder='VEN + ROG + EN';
const vendettaFury='VEN + ROL + EN';
for(const [raw,number] of [[vendettaOrder,'R06'],[vendettaFury,'R01']]){
 const matches=matchCards(raw,catalog,26),p=catalog.cards[matches[0].id];
 assert.deepEqual(p.slice(2,4),['VEN',number]);
 assert.equal(matches[0].reason,'Rune code (check)');
 assert.equal(runeChoices(matches,catalog,raw).length,1);
 assert.equal(evaluateLive(matches,catalog).ready,false);
}
const withName=matchCards('Order Rune\n'+vendettaOrder,catalog,26);
assert.equal(withName[0].reason,'Collector number');
assert.deepEqual(catalog.cards[withName[0].id].slice(2,4),['VEN','R06']);
assert.equal(matchCards('U N L · R 06',catalog,26)[0].reason,'Collector number');
const onlyCode=runeChoices(matchCards('R06',catalog,26),catalog,'R06');
assert.ok(onlyCode.length>1&&onlyCode.every(x=>catalog.cards[x.id][1]==='Order Rune'));
assert.ok(runeChoices(matchCards('Fury Rune\n'+vendettaOrder,catalog,26),catalog,'Fury Rune\n'+vendettaOrder).every(x=>catalog.cards[x.id][1]==='Fury Rune'));
assert.deepEqual(collectorStrip([0,0,100,100]).map(x=>Math.round(x)),[0,88,86,12]);
console.log('PASS: repaired Vendetta rune glyphs, known title confirmation, and choice when the set is unreadable.');
const {battlefieldTitleStrip}=await import('./live-match.mjs');
assert.equal(liveScanPass(6).board,true);
assert.deepEqual(battlefieldTitleStrip([0,0,100,100]).map(x=>Math.round(x)),[6,70,40,7]);
for(const sample of ['TOKEN BATTLEFIELD\nBaron Pit\nUnits can move here from anywhere.','BaronPit','UNL T01\nBaron Pit']){
 assert.deepEqual(token(sample).choices.map(c=>c[0]),['Gold // Baron Pit']);
}
assert.equal(token('Baron Nashor\nAs you play me, add the Baron Pit battlefield token.'),null);
console.log('PASS: landscape token title band, Baron Pit / Gold pair, and false-match guard.');


// A wrong card flashed between two scans never independently queues.
const observe=(old,key,frame,credible=true,wide=false)=>confirmLiveCapture(old,{key,frame,credible,wide});
const ghost=observe(null,'Ghost',1);
assert.equal(ghost.count,1);
assert.equal(observe(ghost,'Ghost',1).count,1,'two crops of the same image do not count twice');
assert.equal(observe(ghost,'Ghost',2,true,true).count,1,'wide fallback cannot confirm');
const real=observe(ghost,'Real',2);
assert.equal(real.count,1);
assert.equal(observe(real,'Real',3).count,2);
assert.equal(observe(real,'Real',9).count,1,'stale evidence cannot carry across cards');
assert.equal(observe(real,'Wrong',3,false),null,'conflicting low-confidence frames clear the vote');
assert.equal(observe(real,'Real Alt',3).count,1,'alternate printing cannot confirm the base card');
console.log('PASS: live auto-queue needs two fresh captures of the same printing.');
