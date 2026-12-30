import { createLane } from './trials.js';

// Simulate the actual game using only forward and jump. Each attempt varies
// launch timing and the second press. Never teleport past a platform.
export function landingInput(s,{lead,delay}) {
  const p=s.player;
  const tile=s.platforms[p.ground];
  const guard=s.enemies.some(e=>e.x>=p.x && e.x-p.x<60);
  const leaving=tile && tile.kind!=='flag' && (p.x>=tile.x+tile.w-lead || guard ||
    (tile.kind==='crumble' && tile.crack>=(tile.hold || 32)-4));
  const airborne=!tile && p.vy>=delay && p.jumps>0;
  return {right:true,jump:!s.held && !!(leaving || airborne)};
}

export function proveLandings(config,progress) {
  const seed=42;
  const policies=[10,26,4,44,18,60].flatMap(lead=>[5,8,2,10].map(delay=>({lead,delay})));
  for(const [i,policy] of policies.entries()) {
    const lane=createLane('platformer',{config},seed),s=lane.state;
    const stages=[];
    let frames=0;
    while(!s.over && !s.falls && frames<5400) {
      const level=s.level;
      lane.step(landingInput(s,policy));
      frames++;
      if(s.level!==level || s.won) stages.push(frames);
    }
    progress?.({stage:'routes',completed:i+1,total:policies.length});
    if(s.won && !s.falls) return {seed,policy,frames,score:s.score,stages};
  }
  return null;
}

export function landingPilot(config,run) {
  const lane=createLane('platformer',{config},run.seed);
  return {...lane,advance() {
    if(lane.state.over || lane.state.frame>=run.frames) return false;
    lane.step(landingInput(lane.state,run.policy));
    return true;
  }};
}
