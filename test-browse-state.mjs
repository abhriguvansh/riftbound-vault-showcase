import assert from 'node:assert/strict';
import {createBrowseMemory,browseFieldIds,browseScrollOptions} from './src/browse-state.mjs';
const memory=createBrowseMemory(3), query={search:'ashe',buyColor:'Mind',sort:'buy-color'};
memory.remember('wanted:',850,query);
query.search='changed';
memory.remember('owned:f:Vi Current',420,{search:'inferna'});
memory.remember('decks:',180);
assert.deepEqual(memory.read('wanted:'),{scrollY:850,fields:{search:'ashe',buyColor:'Mind',sort:'buy-color'}});
assert.deepEqual(memory.read('owned:f:Vi Current'),{scrollY:420,fields:{search:'inferna'}});
assert.deepEqual(memory.read('decks:'),{scrollY:180,fields:{}});
assert.deepEqual(memory.read('decks:unvisited'),{scrollY:0,fields:{}});
memory.read('wanted:').fields.search='do not mutate';
assert.equal(memory.read('wanted:').fields.search,'ashe');
memory.remember('decks:one',0);
assert.deepEqual(memory.read('wanted:'),{scrollY:0,fields:{}});
assert.ok(browseFieldIds(true).some(([name])=>name==='buyColor'));
assert.ok(!browseFieldIds(false).some(([name])=>name==='buyColor'));
console.log('PASS: distinct browsing positions, new destinations begin at top, input state preserved on return.');

assert.deepEqual(browseScrollOptions(memory.read('decks:unvisited')),{top:0,left:0,behavior:'smooth'});
assert.deepEqual(browseScrollOptions(memory.read('decks:unvisited'),true),{top:0,left:0,behavior:'instant'});
assert.deepEqual(browseScrollOptions(memory.read('decks:')),{top:180,left:0,behavior:'instant'});
console.log('PASS: new destinations ease to the top; saved offsets and reduced motion are immediate.');

const {filterWithCounts,selectFacet,labelOptionCounts}=await import('./src/browse-state.mjs');
const sample=[
 {name:'Alpha A',color:['Mind'],finish:'Foil',qty:4,group:'primary'},
 {name:'Alpha B',color:['Mind','Order'],finish:'Standard',qty:1,group:'secondary'},
 {name:'Alpha C',color:['Fury'],finish:'Foil',qty:2,group:'primary'},
 {name:'Other',color:['Mind'],finish:'Foil',qty:1,group:'primary'},
 {name:'Alpha D',color:['Mind'],finish:'Foil',qty:1,group:'secondary'},
];
const facet=(value,options,accepts)=>({value,options,accepts:(row,v)=>!v||accepts(row,v)});
const fields=[
 facet('Mind',['','Mind','Fury','Order','Calm'],(row,v)=>row.color.includes(v)),
 facet('Foil',['','Foil','Standard'],(row,v)=>row.finish===v),
 facet('primary',['','primary','secondary'],(row,v)=>row.group===v),
];
const search=row=>row.name.startsWith('Alpha');
const {matches,counts}=filterWithCounts(sample,search,fields);
assert.deepEqual(matches.map(row=>row.name),['Alpha A']);
assert.deepEqual([...counts[0]],[['',2],['Mind',1],['Fury',1],['Order',0],['Calm',0]]);
assert.equal(counts[1].get('Foil'),1,'count printings, not physical copies');
assert.equal(counts[2].get('secondary'),1,'scope alternatives respect other filters');
for(let i=0;i<fields.length;i++)for(const v of fields[i].options){
 const direct=sample.filter(row=>search(row)&&fields.every((f,j)=>f.accepts(row,j===i?v:f.value)));
 assert.equal(counts[i].get(v),direct.length);
}
const field={value:'Mind',options:[{value:'Mind',textContent:'Mind (Blue)',dataset:{}}]};
assert.deepEqual(selectFacet(field,search).options,['Mind']);
labelOptionCounts(field,new Map([['Mind',12]]));
assert.equal(field.options[0].textContent,'Mind (Blue) · 12');
labelOptionCounts(field,new Map([['Mind',0]]));
assert.equal(field.options[0].textContent,'Mind (Blue) · 0');
assert.equal(field.value,'Mind');
console.log('PASS: replacing a facet predicts visible printings, retains other filters, and keeps zero counts and stable labels.');

const all={value:'*',options:[{value:'*',textContent:'All folders',dataset:{}}]};
labelOptionCounts(all,new Map([['*',35]]));
assert.equal(all.options[0].textContent,'All · 35');
assert.equal(all.options[0].dataset.baseLabel,'All folders');
assert.equal(all.title,'All folders · 35 matching printings');
