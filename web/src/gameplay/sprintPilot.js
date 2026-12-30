import { createLane } from './trials.js';
import { validSprint } from './sprint.js';

// Drive ordinary press/release edges after the previous row has passed.
// The pilot never sets a lane, changes a collision or grants a shield.
export function sprintPilot(config,lag=0) {
  if (!validSprint(config?.sprint)) return null;
  const lane=createLane('racing',{config},42);
  const s=lane.state;
  const {first,interval,occupied}=s.timing;
  function nextInput() {
    const target=s.course.rows[s.passed]?.indexOf('*');
    const start=s.passed===0 ? first-32 : first+(s.passed-1)*interval+occupied;
    const move=s.frame+1-start-lag;
    if (s.frame===0) return {shoot:true};
    if (target==null || move<0 || move%2) return {};
    return {left:target<s.lane,right:target>s.lane};
  }
  return {...lane,nextInput,advance(){lane.step(nextInput());return !s.over;}};
}

export function verifySprint(config,progress) {
  const runs=[];
  for(const lag of [0,5,10]) {
    const pilot=sprintPilot(config,lag);
    if (!pilot) return null;
    const {state}=pilot;
    while (state.frame<state.timing.finish && pilot.advance()) { /* run to finish */ }
    runs.push({lag,won:!!state.won,frames:state.frame,collected:state.collected,saves:state.saves,
      score:state.score,crash:state.crash});
    progress?.({stage:'validation',completed:runs.length,total:3});
  }
  return {runs,cleared:runs.filter(r=>r.won).length,perfect:runs.filter(r=>r.won && r.collected===18).length};
}
