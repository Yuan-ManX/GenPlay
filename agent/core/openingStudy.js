import { openingConfig, openingProfiles } from '../../shared/opening.js';
import { createLane } from '../../web/src/gameplay/trials.js';
import { actionsFor, decodeInput, compareRuns } from '../../web/src/gameplay/evolution.js';
import { campaignInput } from './resonanceProbe.js';

const horizon=600;
function steerSnake(state,index) {
  const {body,food,dir,cols,rows}=state;
  const head=body[0];
  const moves=[['right',1,0],['down',0,1],['left',-1,0],['up',0,-1]];
  let best=Infinity,action;
  for (const [name,dx,dy] of moves) {
    const x=head.x+dx,y=head.y+dy;
    if (dx===-dir.x && dy===-dir.y || x<0 || y<0 || x>=cols || y>=rows ||
        body.some(p=>p.x===x && p.y===y)) continue;
    const d=Math.abs(x-food.x)+Math.abs(y-food.y);
    const preference=index===0 ? Math.abs(dy) : index===1 ? Math.abs(dx) : Number(dx!==dir.x || dy!==dir.y);
    if (d+preference*.25<best) { best=d+preference*.25; action=name; }
  }
  return action ? {[action]:true} : {};
}

function controls(genre,s,frame,index) {
  if (genre==='snake') return steerSnake(s,index);
  if (genre==='breakout') {
    const dx=s.ball.x-s.paddle.x-s.paddle.w/2;
    const margin=[6,18,30][index];
    return {launch:true,left:dx< -margin,right:dx>margin};
  }
  if (genre==='racing') {
    const danger=s.obstacles.filter(o=>o.y<s.player.y+s.player.h && o.y>s.player.y-[135,85,55][index]);
    const occupied=lane=>danger.some(o=>Math.floor(o.x/s.laneW)===lane);
    if (!occupied(s.lane) || frame%[4,8,12][index]) return {};
    const left=s.lane>0 && !occupied(s.lane-1);
    const right=s.lane+1<s.lanes && !occupied(s.lane+1);
    return left && (!right || index!==1) ? {left:true} : {right};
  }
  return campaignInput(genre,s,frame,index);
}

// Measure a concrete interaction, independent of passive points and bonuses.
function firstEvent(genre,s,startCount) {
  switch (genre) {
    case 'adventure':
    case 'platformer': return s.coins.length<startCount || s.level>1;
    case 'shooter': return s.kills>0;
    case 'snake': return s.food!==startCount;
    case 'breakout': return s.bricks.length<startCount;
    case 'racing': return s.obstacles.some(o=>o.y>=s.player.y+s.player.h);
  }
}

function measure(genre,config,seed,index,lag,inputs) {
  const lane=createLane(genre,{config},seed);
  const s=lane.state;
  const count=s.coins?.length ?? s.bricks?.length ?? s.food;
  // A second map seed alone changes nothing on fixed layouts. Repeat
  // the held-out run with delayed controls, equally for both versions.
  const queue=Array(lag).fill({});
  let first=null;
  for (let frame=0;frame<(inputs?.length ?? horizon) && !s.over && !s.won;frame++) {
    if (inputs) lane.step(inputs[frame]);
    else {
      queue.push(controls(genre,s,frame,index));
      lane.step(queue.shift());
    }
    if (first===null && firstEvent(genre,s,count)) first=frame+1;
  }
  if (inputs) {
    const {score,status,frame}=lane.report();
    return {first,score,status,frame,chains:s.relay?.clears ?? 0};
  }
  return {first,lost:!!s.over && !s.won,won:!!s.won,chains:s.relay?.clears ?? 0};
}

function evaluate(genre,config,seed,lag=0) {
  const runs=[0,1,2].map(index=>measure(genre,config,seed,index,lag));
  const times=runs.map(r=>r.first).filter(Number.isFinite).sort((a,b)=>a-b);
  return {seed,lag,runs,hits:times.length,median:times.length>=2 ? times[1] : null,
    losses:runs.filter(r=>r.lost).length};
}

function improves(base,candidate) {
  if (candidate.hits<base.hits || candidate.median==null || candidate.losses===candidate.runs.length || candidate.losses>base.losses) return false;
  // Do not trade a previously successful route, completed run or authored
  // chain activation for a better median on another route.
  if (base.runs.some((run,i)=>{
    const next=candidate.runs[i];
    return (run.first && !next.first) || (!run.lost && next.lost) ||
      (run.won && !next.won) || (run.chains && !next.chains);
  })) return false;
  return base.median==null || candidate.median<=base.median-Math.max(2,Math.ceil(base.median*.05));
}

function settings(genre,config) {
  const p=openingProfiles[genre];
  const original=config?.[p?.group]?.[p?.key];
  if (!p || !Number.isFinite(original) || original<p.min || original>p.max) return null;
  const values=new Set();
  for (const factor of [.9,1.1,.8,1.2,.7,1.3]) {
    const value=Number((original*factor).toFixed(p.integer ? 0 : 2));
    if(value!==original && value>=p.min && value<=p.max) values.add(value);
  }
  return {p,original,values:[...values]};
}

// Runs only inside the recording worker, after evolveRounds has validated
// the tapes. Keep measurements for the exact candidates, never the inputs.
export function measureRecordings({genre,config,recordings}) {
  // A practice start gives no evidence about the original opening.
  if(recordings.some(r=>r.practice)) return null;
  const setup=settings(genre,config);
  if (!setup) return null;
  const {p,original,values}=setup;
  const actions=actionsFor(genre);
  const rounds=recordings.map(({seed,tape})=>{
    const inputs=tape.map(mask=>decodeInput(actions,mask));
    const replay=cfg=>measure(genre,cfg,seed,0,0,inputs);
    return {seed,base:replay(config),variants:values.map(value=>replay(openingConfig(config,p,value)))};
  });
  return {genre,param:p.param,original,values,rounds};
}

function checkRecordings(recorded,value) {
  const index=recorded.values.indexOf(value);
  let gains=0,regressions=0;
  const rounds=recorded.rounds.map(({base,variants})=>{
    const next=variants[index];
    const worse=compareRuns(next,base)<0 || next.score<base.score || next.chains<base.chains ||
      (base.first!==null && (next.first===null || next.first>base.first)) ||
      (next.status==='结束' && next.frame<base.frame);
    const faster=next.first!==null && (base.first===null ||
      next.first<=base.first-Math.max(2,Math.ceil(base.first*.05)));
    if (worse) regressions++;
    else if (faster) gains++;
    return {base,next,outcome:worse ? 'worse' : faster ? 'faster' : 'same'};
  });
  return {value,gains,regressions,rounds};
}

export function studyOpening({genre,config,seed,recorded},progress) {
  const setup=settings(genre,config);
  if (!setup) throw new Error('当前参数不支持开局试验。');
  const {p,original,values}=setup;
  if (recorded && (recorded.genre!==genre || recorded.param!==p.param || recorded.original!==original ||
      JSON.stringify(recorded.values)!==JSON.stringify(values))) throw new Error('请重新录制当前版本。');
  // Offset the first random draw by roughly half the playfield.
  let verifySeed=(seed+1337)>>>0;
  while (recorded?.rounds.some(round=>round.seed===verifySeed)) verifySeed=(verifySeed+1337)>>>0;
  const base=evaluate(genre,config,seed);
  const candidates=values.map((value,i)=>{
    const trial=evaluate(genre,openingConfig(config,p,value),seed);
    progress?.({stage:'variants',completed:i+1,total:values.length});
    return {value,trial};
  });
  // Selection uses only the first seed and the creator's recorded actions.
  // Never search again on the validation seed.
  const ranked=candidates.filter(c=>improves(base,c.trial)).sort((a,b)=>
    b.trial.hits-a.trial.hits || a.trial.losses-b.trial.losses || a.trial.median-b.trial.median ||
    Math.abs(a.value-original)-Math.abs(b.value-original));
  let best=ranked[0],replay;
  if (recorded) {
    progress?.({stage:'replays',completed:recorded.rounds.length,total:recorded.rounds.length});
    const matches=ranked.map(item=>checkRecordings(recorded,item.value));
    const accepted=matches.filter(m=>m.gains>0 && !m.regressions).sort((a,b)=>b.gains-a.gains)[0];
    replay=accepted || matches[0] || {rounds:recorded.rounds.map(({base})=>({base}))};
    // Keep the rejected front-runner as a playable explanation.
    if (accepted && matches[0].regressions) replay.excluded=matches[0];
    best=accepted && ranked.find(c=>c.value===accepted.value);
  }
  progress?.({stage:'validation',completed:1,total:1});
  const validation=evaluate(genre,config,verifySeed,4);
  let choice=null;
  if (best) {
    const check=evaluate(genre,openingConfig(config,p,best.value),verifySeed,validation.lag);
    if(improves(validation,check)) choice={...best,validation:check};
    else if (replay) delete replay.excluded;
  }
  let reason=null;
  if (!choice) {
    if (best) reason='validation';
    else if (replay?.value) reason=replay.regressions ? 'replayLoss' : 'replayFlat';
    else reason=candidates.some(c=>c.trial.median!=null && (base.median==null ||
      c.trial.median<base.median) && c.trial.losses>base.losses) ? 'losses' : 'unchanged';
  }
  return {genre,param:p.param,original,frames:horizon,tested:values.length,base,validation,choice,reason,
    ...(replay && {replay})};
}
