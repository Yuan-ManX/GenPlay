import { createLane } from '../web/src/gameplay/trials.js';
import { recordingScope, scopeStart } from '../web/src/gameplay/practice.js';
import { campaignInput } from '../agent/core/resonanceProbe.js';

export function routeScope(genre,practice) {
  return recordingScope(genre,practice) || (genre==='shooter' ? '1.wave' : '1');
}

// Regenerate controls against the unmodified game. Every candidate receives
// the same inputs, even when an earlier reward changes the pilot's position.
export function scoutRoute(genre,config,scope,seed,index) {
  const practice=scopeStart(genre,scope);
  if(genre==='shooter') practice.kit.fill(index);
  const lane=createLane(genre,{config,practice},seed);
  const inputs=[];
  while(inputs.length<480 && !lane.state.over && lane.state.phase!=='refit') {
    const input=campaignInput(genre,lane.state,inputs.length,index);
    inputs.push(input);
    lane.step(input);
    if(lane.state.level!==practice.stage) {
      inputs.splice(Math.max(0,inputs.length-12));
      break;
    }
  }
  return {seed,index,practice,inputs};
}
