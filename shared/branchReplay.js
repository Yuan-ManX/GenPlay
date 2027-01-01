import { withCampaignRule } from '../web/src/gameplay/resonance.js';
import { reviewRepairs } from './landingReplay.js';
import { landingConfig } from './landing.js';
import { actionsFor, decodeInput } from '../web/src/gameplay/evolution.js';
import { createLane } from '../web/src/gameplay/trials.js';

// Visited paths are passed explicitly. Private rehearsals do not read a save.
export function visit(genre,config,round,previous,scope) {
  const lane=createLane(genre,{config,practice:round.practice,beacons:previous?.lit,paths:previous?.paths},round.seed);
  const state=lane.state;
  const triggers=[],crossings=[];
  for(const [i,input] of round.inputs.entries()) {
    const hits=state.relay.clears;
    lane.step(input);
    if(state.passage?.crossed===state.frame) crossings.push(i+1);
    if(state.relay.clears>hits && state.relay.triggerScope===scope &&
      (!previous || state.relay.triggerRestored)) triggers.push(i+1);
    if(state.over || state.won) break;
  }
  const {frame,status}=lane.report();
  return {frame,status,first:triggers[0] ?? null,triggers,lit:state.relay.lit,stats:state.relay.stats,
    paths:state.relay.paths,crossings,falls:state.falls || 0,hp:state.player.hp,remaining:state.coins?.length,hits:state.hits || 0,kills:state.kills || 0,intercepted:state.intercepted || 0,
    level:state.level,phase:state.phase,refit:state.phase==='refit'};
}

export function prepareRounds(genre,config,recordings) {
  const actions=actionsFor(genre);
  return recordings.map(({seed,tape,practice})=>{
    const round={seed,practice,inputs:tape.map(mask=>decodeInput(actions,mask))};
    return baseline(genre,config,round);
  });
}

export function baseline(genre,config,round) {
  const base=visit(genre,config,round);
  return {...round,base,returnBase:base.lit.length ? visit(genre,config,round,base) : undefined};
}

function regressed(base,run) {
  return (base.status==='通关' && run.status!=='通关') ||
    (run.status==='结束' && (base.status!=='结束' || run.frame<base.frame)) ||
    run.level<base.level || (base.refit && run.level===base.level && !run.refit);
}

export function branchConfig(base,rule,repairs=[]) {
  return withCampaignRule(repairs.reduce(landingConfig,base),rule);
}

export function compareScene(genre,config,rounds,scope) {
  return rounds.map(round=>{
    const start=visit(genre,config,round,undefined,scope);
    const back=start.lit.length ? visit(genre,config,round,start,scope) : null;
    const worse=(before,run)=>regressed(before,run) ||
      (genre==='platformer' && (run.falls>before.falls || run.hp<before.hp)) ||
      (genre==='adventure' && run.level===before.level && (run.hp<before.hp || run.remaining>before.remaining)) ||
      (genre==='shooter' && (run.hits>before.hits || run.kills<before.kills));
    return {seed:round.seed,...(round.index!==undefined && {pilot:round.index}),...(round.practice && {practice:round.practice}),
      ...([start,back].some(run=>run && (run.level!==(round.practice?.stage ?? 1) ||
        (genre==='shooter' && run.phase!==(round.practice?.boss?'boss':'wave')))) && {crossed:true}),
      first:start.first,returnFirst:start.first!=null ? back?.first ?? null : null,lit:start.lit,
      ...(genre==='platformer' && {falls:[round.base.falls,start.falls,back?.falls ?? start.falls]}),
      ...(start.paths && {paths:start.paths,crossings:[start.crossings,back?.crossings || []]}),triggers:[start.triggers,back?.triggers || []],
      ...(genre==='shooter' && {combat:{hits:[round.base.hits,start.hits],kills:[round.base.kills,start.kills],
        intercepted:start.intercepted}}),
      worse:worse(round.base,start) || !!(back && worse(round.returnBase || round.base,back))};
  });
}

export function testBranch(genre,base,rounds,rule,repairs=[]) {
  const config=branchConfig(base,rule,repairs);
  const trials=compareScene(genre,config,rounds,rule.scope);
  const observed=trials.filter(t=>t.first!=null).length;
  const reviewed=repairs.length ? reviewRepairs(base,config,rounds,repairs,trials) : [];
  return {rule,trials,observed,...(repairs.length && {repairs:reviewed}),count:trials.reduce((n,t)=>n+t.triggers[0].length,0),
    valid:!!reviewed && !trials.some(t=>t.worse) && trials.some(t=>t.returnFirst!=null)};
}
