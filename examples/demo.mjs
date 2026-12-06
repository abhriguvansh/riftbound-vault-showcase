import {matchCards} from '../src/match.mjs';
import {resolvePrintingVariant} from '../src/live-match.mjs';
import {applyScanQueue,clean} from '../src/model.mjs';
import {catalog,examples,needs,cardRow} from './demo-data.mjs';
const el=id=>document.getElementById(id);
let rows=[clean({...cardRow(catalog.cards[0]),owned:1})];
const list=(id,lines)=>el(id).replaceChildren(...lines.map(text=>Object.assign(document.createElement('li'),{textContent:text})));
function showCollection(){
 list('collection',rows.map(c=>c.owned+' × '+c.name+' · '+c.set+' '+c.number));
 list('needs',needs.map(([name,count])=>{
  const owned=rows.filter(r=>catalog.cards.some(c=>c[0]===r.name&&c[1]===name)).reduce((sum,c)=>sum+c.owned,0);
  const delta=Math.max(0,count-owned);
  return name+' · '+(delta?delta+' missing':'ready');
 }));
}
function match(){
 const text=el('scan').value,badge=el('badge').value;
 const hits=matchCards(text,catalog,7),p=resolvePrintingVariant(hits,catalog,{text,badge});
 const options=p?.match?[p.match]:p?.choices??hits.slice(0,4);
 el('scan-status').textContent=!options.length?'No match.':p&&!p.match?'Printing unclear. Choose the correct version.':'Select a printing to add it.';
 el('choices').replaceChildren(...options.map(({id,reason})=>{
  const c=catalog.cards[id],button=document.createElement('button');button.type='button';
  button.textContent=c[0]+' · '+c[2]+' '+c[3]+' · '+reason;
  button.onclick=()=>{rows=applyScanQueue(rows,[{card:cardRow(c)}],'Demo deck');showCollection();el('collection-status').textContent='Added one '+c[0]+'.';};
  return button;
 }));
}
function load(){
 const [text,badge]=examples[el('example').value];el('scan').value=text;el('badge').value=badge;match();
}
el('example').onchange=load;el('match').onclick=match;load();showCollection();
