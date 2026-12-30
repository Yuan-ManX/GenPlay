import { createLane } from './trials.js';
import { actionsFor, decodeInput } from './evolution.js';
import { tideStep } from './board.js';

const moves=actionsFor('snake').map(key=>({left:[-1,0],right:[1,0],up:[0,-1],down:[0,1]})[key]);
const key=p=>p.y*24+p.x;

// Search again after every move, since the tail and the remaining goals move.
function steer(s,policy) {
  const occupied=new Set(s.body.map(key));
  const prizes=new Set(s.flowers.map(key));
  const queue=[s.body[0]];
  let first;
  // The second route tries a different initial approach when possible.
  for (const node of queue) {
    for(let i=0;i<4;i++) {
      const k=(i+policy)%4;
      const [dx,dy]=moves[k];
      const next=tideStep(s.board,node.x+dx,node.y+dy);
      const id=key(next);
      if(next.x<0 || next.x>=24 || next.y<0 || next.y>=16 ||
        s.board.rows[next.y][next.x]==='#' || occupied.has(id)) continue;
      const mask=node.mask || 1<<k;
      if(prizes.has(id)) {
        if (policy<2 || s.moves || first && first!==mask) return mask;
        first=mask;
      }
      occupied.add(id); queue.push({...next,mask});
    }
  }
  return first || 0;
}

function reflect(s,policy) {
  const {ball:b,paddle:p}=s;
  if(!b.launched) return 4;
  const center=p.x+p.w/2;
  let target=b.x;
  if (b.vy>0) {
    const ticks=Math.max(0,Math.floor((p.y-b.r-b.y)/b.vy)+1);
    const span=s.W-2*b.r;
    const x=b.x-b.r+b.vx*ticks;
    const landing=b.r+span-Math.abs(((x%(2*span))+2*span)%(2*span)-span);
    const cores=s.bricks.filter(br=>br.tile==='*');
    const core=cores[(s.returns+policy)%cores.length];
    const slope=(core.x+core.w/2-landing)/(p.y-b.r-core.y-core.h-b.r);
    const variation=[0,.14,-.15,.34,-.38,.6,-.56][policy];
    const offset=slope*Math.abs(b.vy)/b.speed/1.1+variation*Math.cos(s.returns*1.7);
    target=landing-Math.max(-.83,Math.min(.83,offset))*p.w/2;
  }
  return Math.abs(center-target)<=p.speed/2 ? 0 : center<target ? 2 : 1;
}

// Only input changes are recorded. A replay runs the real engine with the
// original seed and can hand off to the player at any intermediate frame.
function drive(genre,config,seed,policy,limit) {
  const lane=createLane(genre,{config},seed);
  const s=lane.state,keys=actionsFor(genre);
  const events=[];
  let lastMove=-1,mask=0;
  for(let frame=0;frame<limit;frame++) {
    if (genre==='snake') {
      if(s.moves!==lastMove) {
        lastMove=s.moves;mask=steer(s,policy);
        if(!mask) return null;
      }
    } else mask=reflect(s,policy);
    if (mask!==events.at(-1)?.[1]) events.push([frame,mask]);
    lane.step(decodeInput(keys,mask));
    if (s.won) return {seed,events,frames:frame+1,score:s.score,collected:s.collected};
    if (s.over) break;
  }
  return null;
}

export function proveBoard(genre,config,progress) {
  const runs=[];
  for(const seed of [42,1379]) {
    let best;
    for(let i=0;i<(genre==='snake'?2:7);i++) {
      const policy=genre==='snake' && runs.length ? i+2 : i;
      const run=drive(genre,config,seed,policy,best?.frames ?? 2400);
      if(run && (!best || run.frames<best.frames)) best=run;
    }
    progress?.({stage:'validation',completed:runs.length+1,total:2});
    if (!best) return null;
    runs.push(best);
  }
  return {runs};
}

export function boardPilot(genre,config,run) {
  const lane=createLane(genre,{config},run.seed);
  const keys=actionsFor(genre);
  let index=0;
  return {...lane,advance(){
    if(lane.state.frame>=run.frames) return false;
    if(run.events[index+1]?.[0]===lane.state.frame) index++;
    lane.step(decodeInput(keys,run.events[index][1]));
    return !lane.state.over && !lane.state.won;
  }};
}
