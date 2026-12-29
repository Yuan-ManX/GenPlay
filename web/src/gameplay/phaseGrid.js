// 9 × 5 temple. A gate admits the matching phase. A switch changes it on entry.
export const phaseTiles = {
  '.':'地板','#':'石墙','*':'水晶','o':'换相台','A':'琥珀门','B':'潮汐门',
  '@':'起点','>':'出口','-':'横向巡卫','|':'纵向巡卫','!':'追猎者',
};

export function phasePoint(cell) {
  return {x:64+cell%9*64,y:90+Math.floor(cell/9)*62};
}

export function roomProblem(rows) {
  if (!Array.isArray(rows) || rows.length!==5 || Array.from(rows).some(row=>
    typeof row!=='string' || row.length!==9 || [...row].some(tile=>!Object.hasOwn(phaseTiles,tile)))) {
    return '每间需要 5 行，每行 9 格。';
  }
  const tiles=rows.join('');
  if (tiles.split('@').length!==2 || tiles.split('>').length!==2) return '每间需要一个起点和一个出口。';
  const gems=tiles.split('*').length-1;
  if (gems<1 || gems>6) return '每间需要 1 到 6 颗水晶。';
  if (tiles.replace(/[^!|-]/g,'').length>4) return '每间最多放置 4 个守卫。';
  return null;
}

export function isPhaseSet(rooms) {
  return Array.isArray(rooms) && rooms.length>=1 && rooms.length<=4 && Array.from(rooms).every(r=>!roomProblem(r));
}

// Search the product of position, gate phase and collected crystal bitset.
// Revisiting a switch with different loot can be necessary to reach the exit.
export function solveRoom(rows,start) {
  const error=roomProblem(rows);
  if (error) return {error};
  const board=rows.join('');
  const bits=new Uint8Array(45);
  let all=0;
  for (let i=0;i<45;i++) if (board[i]==='*' && (!start || start.crystals.includes(i))) { bits[i]=all+1; all=2*all+1; }
  const origin=start?.cell ?? board.indexOf('@');
  if (!Number.isInteger(origin) || origin<0 || origin>=45) return {error:'路线受阻'};
  const queue=[origin+45*((bits[origin]<<1) | Number(start?.phase==='B'))];
  const previous=new Int16Array(45*2*(all+1)).fill(-2);
  previous[queue[0]]=-1;
  for (let i=0;i<queue.length;i++) {
    const node=queue[i],cell=node%45;
    const flags=Math.floor(node/45),blue=flags&1;
    if (board[cell]==='>' && (flags>>1)===all) {
      const path=[];
      for (let k=node;k!==-1;k=previous[k]) path.push({cell:k%45,phase:Math.floor(k/45)%2 ? 'B' : 'A'});
      path.reverse();
      return {path,steps:path.length-1,switches:path.filter(p=>board[p.cell]==='o').length,
        crystals:bits.filter(Boolean).length};
    }
    for (const delta of [1,9,-1,-9]) {
      const next=cell+delta;
      if (next<0 || next>=45 || Math.abs(cell%9-next%9)>1) continue;
      const tile=board[next];
      if (tile==='#' || tile===(blue?'A':'B')) continue;
      const code=next+45*((flags ^ Number(tile==='o')) | (bits[next]<<1));
      if (previous[code]!==-2) continue;
      previous[code]=node;
      queue.push(code);
    }
  }
  return {error:'无法集齐水晶并抵达出口。'};
}
