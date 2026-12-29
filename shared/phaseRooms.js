import { roomProblem, solveRoom } from '../web/src/gameplay/phaseGrid.js';

export { solveRoom };

export const roomsSchema={type:'array',minItems:1,maxItems:4,items:{type:'array',minItems:5,maxItems:5,
  items:{type:'string',minLength:9,maxLength:9}}};
export const viewSchema={type:'object',additionalProperties:false,required:['sky'],properties:{
  sky:{type:'string',enum:['flat','dusk','tide','frost']},
  yaw:{type:'integer',minimum:-32,maximum:32},
  pitch:{type:'integer',minimum:32,maximum:60},
  move:{type:'string',enum:['still','glide','follow'],description:'Camera motion during replay only.'},
}};
export const roomFields={
  view:viewSchema,
  rooms:roomsSchema,seed:{type:'integer',minimum:0,maximum:4294967295},count:{type:'integer',minimum:1,maximum:4},
  replace:{type:'integer',minimum:1,maximum:4,description:'Change only this room in the current campaign, counting from one.'},
};
export const roomRequest={type:'object',properties:roomFields,additionalProperties:false};

export function roomDraft(rooms,request,current) {
  const view=request.view ?? current?.diorama;
  return view ? {rooms,view} : {rooms};
}

export function paintCell(rows,cell,tile) {
  const flat=[...rows.join('')];
  if ((tile==='@' || tile==='>') && flat.includes(tile)) flat[flat.indexOf(tile)]='.';
  flat[cell]=tile;
  return rows.map((_,i)=>flat.slice(i*9,i*9+9).join(''));
}

export function roomSetProblem(rooms) {
  if (!Array.isArray(rooms) || !rooms.length || rooms.length>4) return '请选择 1 到 4 间。';
  for (const [i,room] of rooms.entries()) {
    const {error}=solveRoom(room);
    if (error) return (i+1)+' · '+error;
  }
  return null;
}

// Prefer adding a switch to erasing a barrier. Never move an objective.
export function suggestTile(rows) {
  if (roomProblem(rows) || !solveRoom(rows).error) return null;
  for (const [from,to] of [['.','o'],['AB','.'],['#','.']]) {
    let best;
    for (const [cell,tile] of [...rows.join('')].entries()) {
      if (!from.includes(tile)) continue;
      const next=paintCell(rows,cell,to);
      const solution=solveRoom(next);
      if (!solution.error && (!best || solution.steps<best.steps)) best={cell,to,rows:next,steps:solution.steps};
    }
    if (best) return best;
  }
  return null;
}

// Build separate islands with alternating gates. Each island contains a
// landing cell, a switch and a crystal. Only keep rubble that preserves a route.
export function generateRoom(seed,index=0) {
  let n=(seed+Math.imul(index,0x9e3779b9))>>>0;
  const pick=max=>{
    n=(Math.imul(n,1664525)+1013904223)>>>0;
    return Math.floor(n/4294967296*max);
  };
  const cells=Array(45).fill('.');
  const walls=[[4],[2,6],[2,5,7],[1,4,7]][index%4];
  const place=(x0,x1,tile)=>{
    const options=[];
    for (let i=0;i<45;i++) if (cells[i]==='.' && i%9>=x0 && i%9<x1) options.push(i);
    cells[options[pick(options.length)]]=tile;
  };
  place(0,1,'@');
  place(8,9,'>');
  let left=0;
  for (const [i,x] of walls.entries()) {
    for (let j=x;j<45;j+=9) cells[j]='#';
    cells[x+9*pick(5)]=i%2?'A':'B';
    place(left,x,'o');
    place(left,x,'*');
    left=x+1;
  }
  place(left,9,'*');
  const rows=()=>Array.from({length:5},(_,i)=>cells.slice(i*9,i*9+9).join(''));
  let remaining=7-index;
  for (let i=0;i<40 && remaining;i++) {
    const j=pick(45);
    if (cells[j]!=='.') continue;
    cells[j]='#';
    if (solveRoom(rows()).error) cells[j]='.';
    else remaining--;
  }
  const map=rows();
  if (pick(2)) map.reverse();
  return pick(2) ? map.map(row=>[...row].reverse().join('')) : map;
}

export function arrangeRooms(existing,{seed,count,rooms,replace,view,tunePatrols}) {
  // Camera and patrol-only edits keep the authored layout, including its seed.
  if (!rooms && replace==null && seed==null && count==null && (view || tunePatrols)) return existing ?? null;
  seed??=42;
  count??=3;
  if (replace!=null) {
    if (!existing?.[replace-1] || (rooms && rooms.length!==1)) return null;
    return existing.map((room,i)=>i===replace-1 ? rooms?.[0] ?? generateRoom(seed,i) : room);
  }
  return rooms ?? Array.from({length:count},(_,i)=>generateRoom(seed,i));
}
