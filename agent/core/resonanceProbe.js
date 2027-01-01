import { getEngine } from '../../web/src/gameplay/registry.js';

// Each pilot uses only normal controls, with a private RNG and no world id.
// Never merge these probes into the baseline or into the player's journal.
export function campaignInput(genre,s,frame,index) {
  const p=s.player;
  if(genre==='adventure') {
    const path=[
      [[320,338],[576,338],[576,214],[512,214],[256,214],[256,90],[192,90]],
      [[64,90],[192,90],[256,90],[256,214],[512,214],[576,214],[576,338],[320,338]],
      [[256,338],[256,214],[512,214],[576,214],[576,338],[320,338]],
    ][index];
    const [x,y]=path[s.probeTarget || 0] || [576,90];
    const dx=x-p.x-12, dy=y-p.y-12;
    if(Math.hypot(dx,dy)<8) s.probeTarget=(s.probeTarget || 0)+1;
    return {left:dx< -3,right:dx>3,down:dy>3,up:dy< -3,
      shoot:index===2 ? frame%68===47 : index===0 && frame%85===0};
  }
  if(genre==='platformer') {
    const tile=s.platforms[p.ground];
    const near=s.enemies.some(e=>e.x>p.x && e.x-p.x<57 && Math.abs(e.y-p.y)<36);
    const jump=tile ? near || p.x+14>tile.x+tile.w-9-index*8 : p.vy>2 && p.jumps>0;
    return {right:true,jump:index===2 ? frame%52===5 : jump};
  }
  const x=p.x+p.w/2;
  const target=s.enemies.filter(e=>e.y<p.y-40).sort((a,b)=>b.y-a.y)[0];
  const aim=target ? target.x+target.w/2 : 320;
  const dx=index===2 ? Math.cos(frame*.025)*220+320-x : aim-x;
  return {left:dx< -3,right:dx>3,down:true,shoot:index!==1 && s.energy===100 && !s.held};
}

// Replays and the worker share the exact controls and seed. For a return
// rehearsal only the stages lit by this route are carried over in memory.
export function createPilot(genre,config,seed,index,beacons=[],paths,scene={}) {
  let rng=seed>>>0;
  const engine={...getEngine(genre),random() {
    rng=(Math.imul(rng,1664525)+1013904223)>>>0;
    return rng/4294967296;
  }};
  const previous=beacons.length ? {relay:{genre,memory:{runs:1,beacons,paths,history:[]}}} : undefined;
  const state=engine.init({width:640,height:400,practice:scene.practice},config,undefined,previous);
  const relay=state.relay;
  let first=null,steps=0,hits=0;
  function advance(to) {
    while(steps<Math.min(to,900) && !state.over) {
      const before=relay.clears;
      engine.update(state,campaignInput(genre,state,steps++,index));
      if(relay.clears>before && relay.triggerScope===scene.scope && (!beacons.length || relay.triggerRestored)) {
        first??=steps; hits++;
      }
    }
    return {hits,first,frames:steps,lit:relay.lit.slice(),...(relay.paths && {paths:relay.paths})};
  }
  return {advance,state,render:(ctx,tr)=>engine.render(state,ctx,tr)};
}

function routes(genre,config,seed,scene) {
  return [0,1,2].map(i=>{
    const run=createPilot(genre,config,seed,i,[],undefined,scene);
    return {result:run.advance(900),stats:run.state.relay.stats};
  });
}

const coverage=runs=>runs.filter(r=>r.result.hits>0).length;

// Only offer an alternative when the same pilots actually improve. A longer
// window preserves the sequence. A shorter suffix keeps its finishing move.
function propose(genre,config,seed,runs,matched) {
  if(matched===3) return;
  const {chain,span}=config.resonance;
  const observed=seq=>runs.some(r=>!r.result.hits && r.stats[seq.join('/')]);
  function compare(sequence,seconds) {
    const candidate={...config.resonance,chain:sequence,span:seconds};
    const count=coverage(routes(genre,{...config,resonance:candidate},seed));
    if(count>matched) return {chain:sequence,span:seconds,matched:count};
  }
  if(observed(chain)) for(let n=span+1;n<=8;n++) {
    const option=compare(chain,n);
    if(option) return option;
  }
  if(!matched) for(let i=1;i<chain.length;i++) {
    const suffix=chain.slice(i);
    if(!observed(suffix)) continue;
    const option=compare(suffix,span);
    if(option) return option;
  }
}

export function probeResonance(genre,config,seed,scene={}) {
  const runs=routes(genre,config,seed,scene);
  const matched=coverage(runs);
  const attempts=runs.map(({result},i)=>{
    const returnFirst=result.lit.length
      ? createPilot(genre,config,seed,i,result.lit,result.paths,scene).advance(900).first : null;
    return {...result,returnFirst};
  });
  const alternative=!scene.scope && config.resonance?.chain && propose(genre,config,seed,runs,matched);
  return {attempts,matched,...(scene.scope && {scene}),returnMatched:attempts.filter(a=>a.returnFirst!==null).length,
    ...(alternative && {alternative})};
}
