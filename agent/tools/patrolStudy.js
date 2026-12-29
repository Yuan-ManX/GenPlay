import { runRooms } from '../../web/src/gameplay/roomRun.js';
import { phasePoint } from '../../web/src/gameplay/phaseGrid.js';
import { paintCell } from '../../shared/phaseRooms.js';

// Change a single sentry in the room where the pilot fell. Rank nearby
// moves first and require the *whole* journey to pass with identical stats.
export function studyPatrols(config,baseline,progress) {
  if (baseline?.won || baseline?.hp!==0 || baseline.stuck) return null;
  const index=baseline.cleared;
  const rows=config.phaseRooms[index];
  const flat=rows.join('');
  const loss=baseline.beats.at(-1);
  const moves=[];
  for (let from=0;from<45;from++) {
    if (!'-|!'.includes(flat[from])) continue;
    const p=phasePoint(from);
    for (let to=0;to<45;to++) {
      if (flat[to]!=='.') continue;
      const q=phasePoint(to);
      const steps=Math.abs(from%9-to%9)+Math.abs(Math.floor(from/9)-Math.floor(to/9));
      const distance=Math.hypot(q.x-loss.x,q.y-loss.y);
      if (distance>30) moves.push({from,to,steps,distance,origin:Math.hypot(p.x-loss.x,p.y-loss.y)});
    }
  }
  moves.sort((a,b)=>a.steps-b.steps || a.origin-b.origin || b.distance-a.distance);
  const total=Math.min(18,moves.length);
  for (let i=0;i<total;i++) {
    const {from,to}=moves[i];
    const revised=paintCell(paintCell(rows,from,'.'),to,flat[from]);
    const rooms=config.phaseRooms.map((map,n)=>n===index ? revised : map);
    const guide=runRooms({...config,phaseRooms:rooms});
    progress?.(i+1,total);
    if (guide?.won) return {rooms,guide,patrol:{room:index+1,from,to,guard:flat[from],attempts:i+1,
      loss:loss.frame,frames:guide.frames,hp:guide.hp}};
  }
  return null;
}
