import { phasePoint, isPhaseSet, solveRoom } from './phaseGrid.js';
import { getEngine } from './registry.js';

// The guide drives the same pointer controls as a player. It has no saved
// world id, invulnerability or access to position setters.
export function roomPilot(config) {
  if (!isPhaseSet(config?.phaseRooms)) return null;
  const routes=config.phaseRooms.map(room=>solveRoom(room));
  if (routes.some(r=>r.error)) return null;
  const engine=getEngine('adventure');
  const state=engine.init({width:640,height:400},config);
  const splits=[],beats=[];
  function mark(event) {
    beats.push({event,frame:state.frame,room:state.level,x:Math.round(state.player.x+12),y:Math.round(state.player.y+12)});
  }
  mark('start');
  let cursor=1,travel=0,started=0,flips=0,stuck=false;
  function step() {
    if (state.over || stuck) return false;
    const room=state.level;
    const hp=state.player.hp,coins=state.coins.length,phase=state.phase;
    const waypoint=routes[room-1].path[cursor];
    if (!waypoint || ++travel>72) { stuck=true; return false; }
    const {x,y}=phasePoint(waypoint.cell);
    if (travel===1) engine.onPointer(state,x,y,false,false);
    engine.update(state,{});
    if (state.level!==room) mark('start');
    else if (state.over) mark(state.won?'win':'loss');
    else if (state.player.hp<hp) mark('hurt');
    else if (phase!==state.phase) mark('switch');
    else if (state.coins.length<coins) mark('gem');
    if (state.level!==room || state.won) {
      splits.push({steps:routes[room-1].steps,frames:state.frame-started,flips:state.flips-flips});
      started=state.frame; flips=state.flips; cursor=1; travel=0;
    } else if (Math.hypot(state.player.x+12-x,state.player.y+12-y)<.01) {
      cursor++; travel=0;
    }
    return !state.over;
  }
  function report() {
    return {won:!!state.won,cleared:splits.length,total:routes.length,frames:state.frame,
      flips:state.flips,hp:state.player.hp,splits,stuck,beats};
  }
  return {state,step,report,render:(ctx,tr,shot)=>engine.render(shot ? {...state,shot} : state,ctx,tr)};
}

export function runRooms(config,onRoom,signal) {
  const pilot=roomPilot(config);
  if (!pilot) return null;
  const {state}=pilot;
  while (!signal?.aborted) {
    const level=state.level;
    const next=pilot.step();
    if (level!==state.level || state.won) onRoom?.(level,config.phaseRooms.length);
    if (!next) break;
  }
  return pilot.report();
}
