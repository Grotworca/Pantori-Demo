'use strict';
// Pointer capture belongs to stable containers, never to a tray button that is rebuilt.
function clampPieceAnchor(point,shape,size){
 if(!point||!shape)return point;
 const dims=Array.isArray(size)?size:[size,size],a=shape[0];
 return point.map((v,i)=>Math.max(a[i]-Math.min(...shape.map(c=>c[i])),Math.min(dims[i]-1-Math.max(...shape.map(c=>c[i]))+a[i],v)));
}
// Offset from the bounding-box centre to the engine's first-cell anchor.
function pieceCenterOffset(shape){return [0,1].map(i=>shape[0][i]-(Math.min(...shape.map(c=>c[i]))+Math.max(...shape.map(c=>c[i])))/2);}
function installPieceDrag(o){
 let gesture=null,secondary=null;
 const overTrash=e=>{const el=o.trash;if(!el||el.hidden)return false;const r=el.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom};
 const update=(p,s)=>o.update(clampPieceAnchor(p,o.shape(),o.size()),clampPieceAnchor(s,o.shape(),o.size()));
 // The second finger rotates without taking ownership of the held piece.
 document.addEventListener('pointerdown',e=>{
  if(!gesture||!gesture.started||e.pointerType!=='touch'||e.pointerId===gesture.id||secondary)return;
  secondary={id:e.pointerId,x:e.clientX,y:e.clientY};e.preventDefault();
 },{capture:true,passive:false});
 document.addEventListener('pointermove',e=>{
  if(!gesture||!secondary||secondary.id!==e.pointerId)return;
  e.preventDefault();const dx=e.clientX-secondary.x,dy=e.clientY-secondary.y;
  if(Math.max(Math.abs(dx),Math.abs(dy))>=32){o.rotate?.();if(gesture.moved){const raw=centeredPoint(gesture.last);update(raw.map(Math.round),raw);}secondary.x=e.clientX;secondary.y=e.clientY;}
 },{capture:true,passive:false});
 for(const name of ['pointerup','pointercancel'])document.addEventListener(name,e=>{
  if(secondary?.id===e.pointerId){e.preventDefault();secondary=null;o.suppress();}
 },{capture:true,passive:false});
 const point=e=>{const r=o.surface.getBoundingClientRect(),n=o.size(),dims=Array.isArray(n)?n:[n,n];return [(e.clientX-r.left)/r.width*dims[0]-.5,(e.clientY-r.top)/r.height*dims[1]-.5]};
 const centeredPoint=e=>{const offset=pieceCenterOffset(o.shape());return point(e).map((v,i)=>v+offset[i]);};
 const inside=e=>{const r=o.surface.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<r.left+r.width&&e.clientY>=r.top&&e.clientY<r.top+r.height};
 function move(e){
  if(!gesture||gesture.id!==e.pointerId)return;
  if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>4)gesture.moved=true;
  if(!gesture.moved)return;
  e.preventDefault();
  if(!gesture.started){o.select(gesture.piece);gesture.started=true;}
  if(!gesture.lifted){gesture.lifted=true;o.lift?.();}
  gesture.last=e;
  const raw=centeredPoint(e);
  update(raw.map(Math.round),raw);
 }
 function end(e,cancel=false){
  if(!gesture||gesture.id!==e.pointerId)return;
  const g=gesture;
  if(!cancel)move(e);
  gesture=null;secondary=null;
  if(!cancel&&!g.moved&&!g.started){o.suppress();(o.click||o.select)(g.piece);if(g.root.hasPointerCapture?.(e.pointerId))g.root.releasePointerCapture(e.pointerId);return;}
  if(g.moved||g.started){o.suppress();e.preventDefault();}
  if(!cancel&&g.started&&overTrash(e)){o.discard?.();}
  else if(cancel||!inside(e)){if(g.started)update(null,null);}
  else if(g.started){const raw=g.moved?centeredPoint(e):point(e).map((v,i)=>v+g.offset[i]);update(raw.map(Math.round),null);o.drop();}
  if(g.root.hasPointerCapture?.(e.pointerId))g.root.releasePointerCapture(e.pointerId);
 }
 for(const [root,tray] of [[o.board,false],[o.tray,true]]){
  root.onpointerdown=e=>{
   if(gesture||e.isPrimary===false||(e.button!==undefined&&e.button!==0))return;
   o.mode(e.pointerType!=='mouse');
   const selected=o.selected(),pos=point(e),cell=pos.map(Math.round);
   const piece=tray?e.target.closest('[data-piece]')?.dataset.piece:null;
   const hit=!tray?o.hit(...cell):null;
   // On touch, an unselected map remains scrollable. Tap a piece first to move it.
   if(tray&&!piece)return;
   if(!tray&&!selected&&(e.pointerType!=='mouse'||!hit))return;
   let offset=[0,0],started=!tray&&!!selected;
   if(!tray){
    const shape=selected?o.shape():hit.cells;
    const anchor=shape[0];
    let old=selected?o.hover():[hit.x+anchor[0],hit.y+anchor[1]];
    if(old&&shape.some(c=>c[0]+old[0]-anchor[0]===cell[0]&&c[1]+old[1]-anchor[1]===cell[1]))offset=old.map((v,i)=>v-pos[i]);
   }
   gesture={id:e.pointerId,x:e.clientX,y:e.clientY,root,piece:piece||hit?.id||selected,offset,moved:false,started};
   if(started){e.preventDefault();update(pos.map((v,i)=>Math.round(v+offset[i])),null);}
   root.setPointerCapture?.(e.pointerId);
  };
  root.onpointermove=move;root.onpointerup=e=>end(e);root.onpointercancel=e=>end(e,true);root.onlostpointercapture=e=>end(e,true);
 }
 return {active:()=>!!gesture,cancel:()=>{if(gesture){const g=gesture;gesture=null;secondary=null;if(g.root.hasPointerCapture?.(g.id))g.root.releasePointerCapture(g.id);update(null,null)}}};
}

// Keep a stable pivot through successive rotations, including even-width shapes.
function centeredTransformPlacement(p,cells,size){
 const oldOffset=pieceCenterOffset(p.cells),offset=pieceCenterOffset(cells);
 const center=p.transformCenter||[p.x+p.cells[0][0]-oldOffset[0],p.y+p.cells[0][1]-oldOffset[1]];
 const anchor=clampPieceAnchor(center.map((v,i)=>Math.round(v+offset[i])),cells,size);
 return {...p,cells,x:anchor[0]-cells[0][0],y:anchor[1]-cells[0][1],transformCenter:center};
}
