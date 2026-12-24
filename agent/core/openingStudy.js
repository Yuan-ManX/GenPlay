import { openingConfig, openingProfiles } from '../../shared/opening.js';
import { createLane } from '../../web/src/gameplay/trials.js';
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

function measure(genre,config,seed,index) {
  const lane=createLane(genre,{config},seed);
  const s=lane.state;
  const count=s.coins?.length ?? s.bricks?.length ?? s.food;
  let first=null;
  for (let frame=0;frame<horizon && !s.over && !s.won;frame++) {
    lane.step(controls(genre,s,frame,index));
    if (first===null && firstEvent(genre,s,count)) first=frame+1;
  }
  return {first,lost:!!s.over && !s.won,won:!!s.won,chains:s.relay?.clears ?? 0};
}

function evaluate(genre,config,seed) {
  const runs=[0,1,2].map(index=>measure(genre,config,seed,index));
  const times=runs.map(r=>r.first).filter(Number.isFinite).sort((a,b)=>a-b);
  return {seed,runs,hits:times.length,median:times.length>=2 ? times[1] : null,
    losses:runs.filter(r=>r.lost).length};
}

function improves(base,candidate) {
  if (candidate.hits<base.hits || candidate.median==null || candidate.losses>base.losses) return false;
  // Do not trade a previously successful route, completed run or authored
  // chain activation for a better median on another route.
  if (base.runs.some((run,i)=>{
    const next=candidate.runs[i];
    return (run.first && !next.first) || (!run.lost && next.lost) ||
      (run.won && !next.won) || (run.chains && !next.chains);
  })) return false;
  return base.median==null || candidate.median<=base.median-Math.max(2,Math.ceil(base.median*.05));
}

export function studyOpening({genre,config,seed}) {
  const p=openingProfiles[genre];
  const original=config[p.group]?.[p.key];
  if (!Number.isFinite(original) || original<p.min || original>p.max) throw new Error('当前参数不支持开局试验。');
  const verifySeed=(seed+1)>>>0;
  const base=evaluate(genre,config,seed);
  const values=new Set();
  for (const factor of [.9,1.1,.8,1.2,.7,1.3]) {
    const value=Number((original*factor).toFixed(p.integer ? 0 : 2));
    if(value!==original && value>=p.min && value<=p.max) values.add(value);
  }
  const candidates=Array.from(values,value=>({
    value,trial:evaluate(genre,openingConfig(config,p,value),seed),
  }));
  const ranked=candidates.filter(c=>improves(base,c.trial)).sort((a,b)=>
    b.trial.hits-a.trial.hits || a.trial.losses-b.trial.losses || a.trial.median-b.trial.median ||
    Math.abs(a.value-original)-Math.abs(b.value-original));
  const validation=evaluate(genre,config,verifySeed);
  // Select on the first seed only. The second seed is a held-out check.
  const best=ranked[0];
  let choice=null;
  if (best) {
    const check=evaluate(genre,openingConfig(config,p,best.value),verifySeed);
    if(improves(validation,check)) choice={...best,validation:check};
  }
  return {genre,param:p.param,original,frames:horizon,tested:values.size,base,validation,choice};
}
