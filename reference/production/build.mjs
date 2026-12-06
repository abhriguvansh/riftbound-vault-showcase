import {mkdir,readFile,writeFile} from 'node:fs/promises';
await mkdir('dist/server',{recursive:true});
const file=async p=>readFile(new URL(p,import.meta.url),'utf8');
const js='text/javascript; charset=utf-8',mime='application/json; charset=utf-8';
const page={html:await file('index.html'),assets:{}};
for(const f of ['app.js','model.mjs','scan.mjs','match.mjs','live-match.mjs','import-text.mjs','market.mjs','deck.mjs','decks-ui.mjs','legality.mjs','archive-import.mjs','deck-qr.mjs','catalog-ui.mjs','activity-ui.mjs'])page.assets['/'+f]=[await file(f),js];
page.assets['/vendor/jsQR.js']=[await file('vendor/jsQR.js'),js];
page.assets['/vendor/jsQR.LICENSE']=[await file('vendor/jsQR.LICENSE'),'text/plain; charset=utf-8'];
page.assets['/style.css']=[await file('style.css'),'text/css; charset=utf-8'];
page.assets['/carbon.css']=[await file('carbon.css'),'text/css; charset=utf-8'];
page.assets['/fonts/geist.woff2']=[(await readFile(new URL('fonts/geist.woff2',import.meta.url))).toString('base64'),'font/woff2','base64'];
page.assets['/fonts/geist.OFL.txt']=[await file('fonts/geist.OFL.txt'),'text/plain; charset=utf-8'];
page.assets['/catalog.json']=[await file('catalog.json'),mime];
page.assets['/manifest.webmanifest']=[await file('manifest.json'),'application/manifest+json'];
page.assets['/vault-mark.svg']=[await file('vault-mark.svg'),'image/svg+xml'];
for(const f of ['tesseract.min.js','worker.min.js'])page.assets['/ocr/'+f]=[await file('vendor/'+f),js];
for(const d of [180,192,512]){
 const f='icon-'+d+'.png';page.assets['/'+f]=[(await readFile(new URL(f,import.meta.url))).toString('base64'),'image/png','base64'];
}
for(const [route,filename,type,encoding] of [['core.wasm.js','core.wasm.js.gz',js,'gzip-js'],['eng.traineddata.gz','eng.traineddata.gz','application/octet-stream','base64']]){
 page.assets['/ocr/'+route]=[(await readFile(new URL('vendor/'+filename,import.meta.url))).toString('base64'),type,encoding];
}
const marketStandalone=(await file('market.mjs')).split('function finishLabel(')[0].replace(/^import .*\n/gm,'').replace(/^export /gm,'');
const seed=await file('market-snapshot.json');
const worker=(await file('worker.mjs')).replace(/^import .*\n/gm,'');
const archiveStandalone=(await file('archive-import.mjs')).replace(/^export /gm,'');
const model=(await file('model.mjs')).replace(/^export /gm,'');
// Keep the Worker single-file while sharing the deck matcher with the client.
const fillModules=['model','match','live-match','market','import-text','deck'];
const fillBundle=[];
const moduleSymbol=name=>'fill_'+name.replaceAll('-','_');
for(const [i,name] of fillModules.entries()){
 let source=await file(name+'.mjs');
 const exports=[...source.matchAll(/^export (?:const|function) (\w+)/gm)].map(m=>m[1]);
 source=source.replace(/^import \{([^}]+)\} from '\.\/([a-z-]+)\.mjs';$/gm,(_,names,dep)=>{
  if(!fillModules.slice(0,i).includes(dep))throw Error('Unknown fill module dependency: '+dep);
  return 'const {'+names+'}='+moduleSymbol(dep)+';';
 }).replace(/^export (?=(?:const|function) )/gm,'');
 if(/^(?:import|export) /m.test(source))throw Error('Unsupported syntax in fill module: '+name);
 fillBundle.push('const '+moduleSymbol(name)+'=(()=>{\n'+source+'\nreturn {'+exports.join(',')+'};\n})();');
}
await writeFile('dist/server/index.js','const page = '+JSON.stringify(page)+';\n'+model+'\n'+marketStandalone+'\n'+archiveStandalone+'\n'+fillBundle.join('\n')+'\nconst {deckCatalog,planFolderFill,compareDeck,planDeckShopping,planDeckBuyGroup}=fill_deck;\nconst marketSeed = '+seed+';\n'+worker);
