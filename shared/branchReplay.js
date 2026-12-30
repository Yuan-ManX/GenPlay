import { actionsFor, decodeInput } from '../web/src/gameplay/evolution.js';
import { createLane } from '../web/src/gameplay/trials.js';

// Visited paths are passed explicitly. Private rehearsals do not read a save.
export function visit(genre,config,round,previous) {
  const lane=createLane(genre,{config,practice:round.practice,beacons:previous?.lit,paths:previous?.paths},round.seed);
  const state=lane.state;
  const triggers=[],crossings=[];
  for(const [i,input] of round.inputs.entries()) {
    const hits=state.relay.clears;
    lane.step(input);
    if(state.passage?.crossed===state.frame) crossings.push(i+1);
    if(state.relay.clears>hits && (!previous || state.relay.restored)) triggers.push(i+1);
    if(state.over || state.won) break;
  }
  const {frame,status}=lane.report();
  return {frame,status,first:triggers[0] ?? null,triggers,lit:state.relay.lit,stats:state.relay.stats,
    paths:state.relay.paths,crossings,hp:state.player.hp,remaining:state.coins?.length,hits:state.hits || 0,kills:state.kills || 0,intercepted:state.intercepted || 0,
    level:state.level,refit:state.phase==='refit'};
}

export function prepareRounds(genre,config,recordings) {
  const actions=actionsFor(genre);
  return recordings.map(({seed,tape,practice})=>{
    const round={seed,practice,inputs:tape.map(mask=>decodeInput(actions,mask))};
    round.base=visit(genre,config,round);
    return round;
  });
}

function regressed(base,run) {
  return (base.status==='通关' && run.status!=='通关') ||
    (run.status==='结束' && (base.status!=='结束' || run.frame<base.frame)) ||
    run.level<base.level || (base.refit && run.level===base.level && !run.refit);
}

export function testBranch(genre,base,rounds,rule) {
  const config={...base,resonance:rule};
  const trials=rounds.map(round=>{
    const start=visit(genre,config,round);
    const back=start.lit.length ? visit(genre,config,round,start) : null;
    const worse=run=>regressed(round.base,run) || (genre==='adventure' && run.level===round.base.level &&
      (run.hp<round.base.hp || run.remaining>round.base.remaining)) || (genre==='shooter' &&
      (run.hits>round.base.hits || run.kills<round.base.kills));
    return {seed:round.seed,...(round.practice && {practice:round.practice}),
      first:start.first,returnFirst:back?.first ?? null,lit:start.lit,
      ...(start.paths && {paths:start.paths,crossings:[start.crossings,back?.crossings || []]}),triggers:[start.triggers,back?.triggers || []],
      ...(genre==='shooter' && {combat:{hits:[round.base.hits,start.hits],kills:[round.base.kills,start.kills],
        intercepted:start.intercepted}}),
      worse:worse(start) || !!(back && worse(back))};
  });
  const observed=trials.filter(t=>t.first!=null).length;
  return {rule,trials,observed,count:trials.reduce((n,t)=>n+t.triggers[0].length,0),
    valid:!trials.some(t=>t.worse) && trials.some(t=>t.returnFirst!=null)};
}
