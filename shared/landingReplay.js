import { createLane } from '../web/src/gameplay/trials.js';
import { actionsFor, decodeInput } from '../web/src/gameplay/evolution.js';

const keys=actionsFor('platformer');

// Separate the launch island, the intended landing and the cause of failure.
// A late jump or a spring can still rescue an apparent miss before a fall.
export function traceLanding(config,{seed,tape,inputs,practice},beacons) {
  const lane=createLane('platformer',{config,practice,beacons},seed);
  const s=lane.state,p=s.player;
  const misses=[],landed=[],losses=[];
  let flight;
  for(let i=0;i<(inputs || tape).length && !s.over;i++) {
    const from=p.ground,feet=p.y+p.h,stage=s.level,falls=s.falls,bounce=s.bounce;
    const frame=i+1;
    lane.step(inputs ? inputs[i] : decodeInput(keys,tape[i]));
    if(s.falls!==falls) {
      losses.push(frame);
      if(flight) misses.push({...flight,fall:frame});
      flight=null;
      continue;
    }
    if(stage!==s.level) { flight=null; continue; }
    const spring=s.bounce!==bounce;
    const ground=spring?s.bounce.platform:p.ground;
    if(ground>=0) {
      if(from!==ground) {
        const t=s.platforms[ground];
        landed.push({stage,platform:ground,frame,margin:Math.floor(Math.min(p.x+p.w-t.x,t.x+t.w-p.x))});
      }
      flight=null;
    }
    if(spring) {
      flight={stage,from:ground,target:ground+1,takeoff:frame,source:'spring'};
      continue;
    }
    if(ground>=0) continue;
    if(from>=0 && from<s.platforms.length-1) {
      const tile=s.platforms[from];
      const collapsed=tile.kind==='crumble' && tile.crack===tile.hold && p.x<tile.x+tile.w && p.x+p.w>tile.x;
      flight={stage,from,target:from+1,takeoff:frame,source:collapsed?'crumble':tile.kind==='lift'?'lift':'jump'};
    }
    if(!flight) continue;
    const tile=s.platforms[flight.target];
    if(p.vy<0) delete flight.edge;
    const short=tile.x-p.x-p.w;
    if(feet<=tile.y+1 && p.y+p.h>=tile.y && p.vy>=0 && short>=0 &&
      tile.crack<(tile.hold || 32) && p.x>s.platforms[flight.from].x+s.platforms[flight.from].w-1) {
      flight.edge={frame,short:Math.ceil(short)};
    }
  }
  return {misses,landed,losses,inAir:!!flight,score:s.score,hp:p.hp,level:s.level,checkpoint:s.checkpoint,won:!!s.won};
}

export function compareLanding(a,b,edit) {
  if(b.hp<a.hp || b.score<a.score || b.level<a.level || (a.won && !b.won) ||
    (b.level===a.level && b.checkpoint<a.checkpoint) ||
    b.losses.some((frame,i)=>a.losses[i]==null || frame<a.losses[i]) ||
    a.landed.some(hit=>!b.landed.some(t=>t.stage===hit.stage && t.platform===hit.platform))) return null;
  const {stage,platform,mechanic}=edit;
  const summary=r=>({falls:r.losses.length,hp:r.hp,score:r.score});
  const result={before:summary(a),after:summary(b),rescued:false};
  if(b.losses.length>=a.losses.length) return result;
  for(const miss of a.misses) {
    if(miss.stage!==stage) continue;
    const incoming=platform===miss.target;
    if(mechanic==='width' ? !incoming || !miss.edge :
      !(incoming && mechanic==='lift') && (miss.from!==platform || miss.source!==mechanic)) continue;
    // Extra survival time on a crumbling platform is not a recovery. The
    // player must actually reach the next island within the recorded window.
    const hit=b.landed.find(t=>t.stage===stage && t.platform===miss.target &&
      (mechanic==='width' ? t.frame===miss.edge.frame : t.frame>miss.takeoff && t.frame<=miss.fall+90));
    if(!hit || hit.margin<1 || b.losses.some(f=>f>=miss.takeoff && f<=hit.frame)) continue;
    return {...result,rescued:true,event:miss.source,frame:hit.frame,margin:hit.margin,takeoff:miss.takeoff,fall:miss.fall,
      ...(miss.edge && {short:miss.edge.short})};
  }
  return result;
}

// Recheck every original recovery with the whole selection in place. A
// return gift may change a jump even if both edits worked on their own.
export function reviewRepairs(base,config,rounds,repairs,trials) {
  const traces=rounds.map((round,i)=>{
    const before=traceLanding(base,round);
    const first=traceLanding(config,round);
    const back=trials[i].lit.length ? traceLanding(config,round,trials[i].lit) : first;
    return {before,first,back};
  });
  const results=[];
  for(const edit of repairs) {
    const checks=traces.map(({before,first})=>compareLanding(before,first,edit));
    for(const [i,{before,back}] of traces.entries()) {
      const visit=compareLanding(before,back,edit);
      if(!checks[i] || !visit || (edit.trials[i]?.rescued && !checks[i].rescued)) return null;
      if(checks[i].rescued) {
        if(!visit.rescued) return null;
        checks[i].backFrame=visit.frame;
      }
    }
    const rescued=checks.filter(t=>t.rescued).length;
    if(!rescued) return null;
    results.push({...edit,trials:checks,rescued});
  }
  return results;
}
