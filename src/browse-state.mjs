// Keep a lightweight session-only snapshot per destination. No cards or
// filter state are persisted remotely, and ordinary redraws never scroll.
export function createBrowseMemory(limit=100){
 const positions=new Map();
 return {
  remember(route,scrollY,fields={}){
   positions.delete(route);positions.set(route,{scrollY:Math.max(0,Number(scrollY)||0),fields:{...fields}});
   if(positions.size>limit)positions.delete(positions.keys().next().value);
  },
  read(route){
   const saved=positions.get(route);
   return saved?{scrollY:saved.scrollY,fields:{...saved.fields}}:{scrollY:0,fields:{}};
  }
 };
}
export const browseFilterFields=[
 ['search','Search',''],['finishFilter','Finish',''],['tagFilter','Tag',''],['sort','Sort','name'],
 ['buyColor','Color',''],['buySet','Set',''],['buyRarity','Rarity','']
];
export const browseFieldIds=buying=>browseFilterFields.filter(([id])=>buying||!id.startsWith('buy'));

// Animate a reset to the top, but restore nonzero positions directly so
// returning to a list does not replay a long journey through its cards.
export function browseScrollOptions({scrollY=0}={},reduceMotion=false){
 return {top:scrollY,left:0,behavior:scrollY===0&&!reduceMotion?'smooth':'instant'};
}

// Count the rows each alternative would show when it replaces its own
// selection while the query and every other selection stay in effect.
export function filterWithCounts(records, queryMatches, facets){
 const counts=facets.map(({options})=>new Map(options.map(value=>[value,0])));
 const matches=[];
 for(const record of records){
  if(!queryMatches(record))continue;
  let miss=-1, multiple=false;
  for(let i=0;i<facets.length;i++){
   const {accepts,value}=facets[i];
   if(accepts(record,value))continue;
   if(miss!==-1){multiple=true;break;}
   miss=i;
  }
  if(multiple)continue;
  if(miss===-1)matches.push(record);
  for(let i=0;i<facets.length;i++){
   if(miss!==-1&&i!==miss)continue;
   const {accepts,options}=facets[i], tally=counts[i];
   for(const value of options)if(accepts(record,value))tally.set(value,tally.get(value)+1);
  }
 }
 return {matches,counts};
}

export function selectFacet(field,accepts){
 return {value:field.value,options:Array.from(field.options,option=>option.value),accepts};
}
export function labelOptionCounts(field,counts){
 for(const option of field.options){
  const base=option.dataset.baseLabel??option.textContent;
  option.dataset.baseLabel=base;
  const value=counts.get(option.value)??0;
  const short=/^All /i.test(base)&&['','*'].includes(option.value)?'All':base;
  const label=short+' · '+value.toLocaleString();
  if(option.textContent!==label)option.textContent=label;
  if(option.value===field.value)field.title=base+' · '+value.toLocaleString()+' matching printings';
 }
}
