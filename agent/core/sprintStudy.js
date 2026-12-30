import { selectLayouts } from './layoutSelection.js';
import { createLane } from '../../web/src/gameplay/trials.js';
import { actionsFor, decodeInput } from '../../web/src/gameplay/evolution.js';
import { generateSprint, sprintConfig, validSprint } from '../../web/src/gameplay/sprint.js';
import { verifySprint } from '../../web/src/gameplay/sprintPilot.js';

// Only the worker sees the controls. Measure both runs at the same cutoff.
// Finishing a recording with the car still on the road is not a race win.
function simulate(config,{seed,inputs}) {
  const lane=createLane('racing',{config},seed);
  const state=lane.state;
  let changes=0;
  for(const input of inputs) {
    const before=state.lane;
    lane.step(input);
    if (state.lane!==before) changes++;
    if (state.over) break;
  }
  const {frame,status}=lane.report();
  return {frame,status,changes,collected:state.collected,passed:state.passed,
    ...(state.over && !state.won && {collisionLane:state.lane+1,...(state.course && {collisionRow:state.crash+1})})};
}

// A session has at most three runs. Keep the original timing and all rows
// outside the recorded collisions. Try both moving a car and moving a pickup.
function repairs(track,rounds) {
  if (!validSprint(track)) return [];
  const hits=new Map();
  for (const {base:{collisionRow:row,collisionLane:lane}} of rounds) {
    if (!row) continue;
    if (!hits.has(row)) hits.set(row,[]);
    hits.get(row).push(lane-1);
  }
  if (!hits.size) return [];
  const tiles=['*##','*#.','*.#','#*#','#*.','.*#','##*','#.*','.#*'];
  let options=[{rows:track.rows,cost:0}];
  const changedRows=[...hits.keys()].sort((a,b)=>a-b);
  for (const n of changedRows) {
    const replacements=tiles.filter(row=>hits.get(n).every(lane=>row[lane]!=='#'));
    if (!replacements.length) return [];
    options=options.flatMap(({rows,cost})=>replacements.map(row=>({
      rows:rows.with(n-1,row),
      cost:cost+[...row].filter((tile,i)=>tile!==rows[n-1][i]).length,
    }))).sort((a,b)=>a.cost-b.cost).slice(0,12);
  }
  return options.map(({rows})=>({track:{...track,rows},changedRows}));
}

export function studySprint({genre,config,recordings},progress) {
  if (genre!=='racing' || (config.player?.lanes ?? 3)!==3) return null;
  const keys=actionsFor(genre);
  const rounds=recordings.map(({seed,tape})=>{
    const round={seed,inputs:tape.map(mask=>decodeInput(keys,mask))};
    round.base=simulate(config,round);
    return round;
  });
  const frames=rounds.reduce((n,r)=>n+r.base.frame,0);
  const turns=rounds.reduce((n,r)=>n+r.base.changes,0);
  const beat=Math.max(36,Math.min(56,Math.round(frames/Math.max(1,turns))));
  const count=24;
  const patches=repairs(config.sprint,rounds);
  const sky=validSprint(config.sprint) ? config.sprint.sky : 'sunset';
  const options=[];
  for(let i=0;i<count;i++) {
    const seed=(rounds[0].seed+Math.imul(i+1,2654435761))>>>0;
    const {track,changedRows}=patches[i] ?? {track:generateSprint(seed,sky,beat+[0,-4,4][i%3])};
    const variant=sprintConfig(config,track);
    const trials=rounds.map(round=>({before:round.base,after:simulate(variant,round)}));
    progress?.({stage:'courses',completed:i+1,total:count});
    // Reject new crashes and earlier losses. Prefer avoiding a crash over
    // adding a pickup, even when the recording ends shortly after the hit.
    if (trials.some(({before:a,after:b})=>b.status==='结束' && (a.status!=='结束'||b.frame<a.frame)
      || a.status==='通关' && b.status!=='通关' || (a.status==='结束' && !b.passed))) continue;
    const rescued=trials.filter(({before:a,after:b})=>a.status==='结束' && b.status!=='结束').length;
    const crystals=trials.reduce((n,r)=>n+r.after.collected,0);
    if (trials.some(({before,after})=>after.collected<before.collected)) continue;
    if (!rescued && !trials.some(({before,after})=>after.collected>before.collected)) continue;
    // At most 54 pickups across three runs. Resolve ties in favour of
    // keeping the creator's track, then the best collection total.
    const rank=rescued*200+(changedRows?100:0)+crystals-Math.abs(beat-track.beat)*.01;
    options.push({rank,track,trials,rescued,count,...(changedRows && {changedRows})});
  }
  const ranked=options.sort((a,b)=>b.rank-a.rank).map(({rank,...option})=>option);
  return selectLayouts(ranked,({track})=>{
    const proof=verifySprint(sprintConfig(config,track));
    return proof?.perfect===3 ? {runs:proof.runs,proof} : null;
  });
}
