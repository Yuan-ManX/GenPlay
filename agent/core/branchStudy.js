import { actionsFor, decodeInput } from '../../web/src/gameplay/evolution.js';
import { createLane } from '../../web/src/gameplay/trials.js';
import { resonanceEvents } from '../../web/src/gameplay/resonance.js';

// Scan only the submitted runs. First and return visits use identical inputs,
// but the second visit inherits just the stages lit during the first.
function replay(genre,config,round,beacons) {
  const lane=createLane(genre,{config,beacons,practice:round.practice},round.seed);
  const state=lane.state;
  let first=null;
  for (const [i,input] of round.inputs.entries()) {
    const hits=state.relay.clears;
    lane.step(input);
    if (state.relay.clears>hits && first===null && (!beacons || state.relay.restored)) {
      first=i+1;
    }
    if (state.over || state.won) break;
  }
  const {frame,status}=lane.report();
  return {frame,status,first,lit:state.relay.lit,stats:state.relay.stats};
}

function regressed(base,run) {
  return (base.status==='通关' && run.status!=='通关') ||
    (run.status==='结束' && (base.status!=='结束' || run.frame<base.frame));
}

function design({chain,frames},index) {
  const theme=[
    {gift:'guard',returnGift:'charge',color:'ice',motion:'wave',cue:'onPickup'},
    {gift:'charge',returnGift:'bonus',color:'amber',motion:'star',cue:'onJump'},
    {gift:'repair',returnGift:'guard',color:'jade',motion:'orbit',cue:'onButton'},
  ][index];
  return {...theme,chain:chain.slice(0,-1),returnChain:chain,
    span:Math.max(1,Math.min(8,Math.ceil((frames+12)/60)))};
}

export function studyBranches({genre,config,recordings}) {
  if (!Object.hasOwn(resonanceEvents,genre) || config.resonance?.mode==='off') return [];
  const actions=actionsFor(genre);
  const rounds=recordings.map(({seed,tape,practice})=>{
    const round={seed,practice,inputs:tape.map(mask=>decodeInput(actions,mask))};
    round.base=replay(genre,config,round);
    return round;
  });
  const groups=new Map();
  for (const {base} of rounds) {
    for (const [key,{chain,count,frames}] of Object.entries(base.stats)) {
      if (chain.length<2 || frames===0) continue;
      const entry=groups.get(key) || {chain,count:0,visits:0,frames:0};
      entry.visits++;
      entry.count+=count;
      entry.frames=Math.max(frames,entry.frames);
      groups.set(key,entry);
    }
  }
  // Favor chains seen in multiple runs, with varied actions. Bound the
  // search even for very dense levels with many simultaneous events.
  const rank=c=>c.visits*10+new Set(c.chain).size*3+Math.min(4,c.count)-Math.abs(c.chain.length-3);
  const candidates=[...groups.values()].sort((a,b)=>rank(b)-rank(a)).slice(0,9);
  const options=[];
  for (const pattern of candidates) {
    const rule=design(pattern,options.length);
    const cfg={...config,resonance:rule};
    const trials=[];
    let reject=false;
    for (const round of rounds) {
      const start=replay(genre,cfg,round);
      const back=start.lit.length ? replay(genre,cfg,round,start.lit) : null;
      if (regressed(round.base,start) || (back && regressed(round.base,back))) {
        reject=true;
        break;
      }
      trials.push({seed:round.seed,...(round.practice && {practice:round.practice}),first:start.first,returnFirst:back?.first ?? null,lit:start.lit});
    }
    if (reject || !trials.some(t=>t.returnFirst!==null)) continue;
    options.push({rule,trials,observed:pattern.visits,count:pattern.count});
    if (options.length===3) break;
  }
  return options;
}
