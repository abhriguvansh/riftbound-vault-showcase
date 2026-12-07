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
