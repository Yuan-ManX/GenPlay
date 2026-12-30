import { islandKey, landingConfig } from '../../shared/landing.js';
import { createLane } from '../../web/src/gameplay/trials.js';
import { actionsFor, decodeInput } from '../../web/src/gameplay/evolution.js';
import { proveLandings } from '../../web/src/gameplay/landingPilot.js';

const keys=actionsFor('platformer');

// Separate the launch island, the intended landing and the cause of failure.
// A late jump or a spring can still rescue an apparent miss before a fall.
function trace(config,{seed,tape,practice}) {
  const lane=createLane('platformer',{config,practice},seed);
  const s=lane.state,p=s.player;
  const misses=[],landed=[],losses=[];
  let flight;
  for(let i=0;i<tape.length && !s.over;i++) {
    const from=p.ground,feet=p.y+p.h,stage=s.level,falls=s.falls,bounce=s.bounce;
    const frame=i+1;
    lane.step(decodeInput(keys,tape[i]));
    if(s.falls!==falls) {
      losses.push(frame);
      if(flight) misses.push({...flight,fall:frame});
      flight=null;
      continue;
    }
    if(stage!==s.level) { flight=null; continue; }
    const spring=s.bounce!==bounce;
    const ground=spring?s.bounce.platform:p.ground;
    if(ground>=0) {
      if(from!==ground) {
        const t=s.platforms[ground];
        landed.push({stage,platform:ground,frame,margin:Math.floor(Math.min(p.x+p.w-t.x,t.x+t.w-p.x))});
      }
      flight=null;
    }
    if(spring) {
      flight={stage,from:ground,target:ground+1,takeoff:frame,source:'spring'};
      continue;
    }
    if(ground>=0) continue;
    if(from>=0 && from<s.platforms.length-1) {
      const tile=s.platforms[from];
      const collapsed=tile.kind==='crumble' && tile.crack===tile.hold && p.x<tile.x+tile.w && p.x+p.w>tile.x;
      flight={stage,from,target:from+1,takeoff:frame,source:collapsed?'crumble':tile.kind==='lift'?'lift':'jump'};
    }
    if(!flight) continue;
    const tile=s.platforms[flight.target];
    if(p.vy<0) delete flight.edge;
    const short=tile.x-p.x-p.w;
    if(feet<=tile.y+1 && p.y+p.h>=tile.y && p.vy>=0 && short>=0 &&
      tile.crack<(tile.hold || 32) && p.x>s.platforms[flight.from].x+s.platforms[flight.from].w-1) {
      flight.edge={frame,short:Math.ceil(short)};
    }
  }
  return {misses,landed,losses,inAir:!!flight,score:s.score,hp:p.hp,level:s.level,checkpoint:s.checkpoint,won:!!s.won};
}

function compare(a,b,edit) {
  if(b.hp<a.hp || b.score<a.score || b.level<a.level || (a.won && !b.won) ||
    (b.level===a.level && b.checkpoint<a.checkpoint) ||
    b.losses.some((frame,i)=>a.losses[i]==null || frame<a.losses[i]) ||
    a.landed.some(hit=>!b.landed.some(t=>t.stage===hit.stage && t.platform===hit.platform))) return null;
  const {stage,platform,mechanic}=edit;
  const summary=r=>({falls:r.losses.length,hp:r.hp,score:r.score});
  const result={before:summary(a),after:summary(b),rescued:false};
  if(b.losses.length>=a.losses.length) return result;
  for(const miss of a.misses) {
    if(miss.stage!==stage) continue;
    const incoming=platform===miss.target;
    if(mechanic==='width' ? !incoming || !miss.edge :
      !(incoming && mechanic==='lift') && (miss.from!==platform || miss.source!==mechanic)) continue;
    // Extra survival time on a crumbling platform is not a recovery. The
    // player must actually reach the next island within the recorded window.
    const hit=b.landed.find(t=>t.stage===stage && t.platform===miss.target &&
      (mechanic==='width' ? t.frame===miss.edge.frame : t.frame>miss.takeoff && t.frame<=miss.fall+90));
    if(!hit || hit.margin<1 || b.losses.some(f=>f>=miss.takeoff && f<=hit.frame)) continue;
    return {...result,rescued:true,event:miss.source,frame:hit.frame,margin:hit.margin,takeoff:miss.takeoff,fall:miss.fall,
      ...(miss.edge && {short:miss.edge.short})};
  }
  return result;
}

const timings={
  lift:{field:'phase',values:[-12,12,-24,24,-40,40,-60,60,0]},
  crumble:{field:'hold',values:[44,56,72,96]},
  spring:{field:'power',values:[110,126,100,134,90,142,150,118]},
};

function candidates(config,misses) {
  const edits=[],maps=new Map(),seen=new Set();
  function offer(edit) {
    const key=JSON.stringify(edit);
    if(!seen.has(key)) { edits.push(edit); seen.add(key); }
  }
  for(const {stage,target,from,source,edge} of misses) {
    if(!maps.has(stage)) maps.set(stage,createLane('platformer',{config,practice:{stage}},42).state);
    const base=maps.get(stage),tiles=base.platforms;
    function params(platform) {
      const saved=config.platform?.landings?.[islandKey(stage,platform)];
      return {stage,platform,extend:tiles[platform].extend || 0,checkpoint:!!saved?.checkpoint};
    }
    function tune(platform,kind) {
      const {field,values}=timings[kind],previous=tiles[platform][field];
      for(const value of values) {
        if(value===previous || (kind==='crumble' && value<previous)) continue;
        offer({...params(platform),mechanic:kind,previous,value});
      }
    }
    if(tiles[target]?.kind==='lift') tune(target,'lift');
    if(source!=='jump') tune(from,source);
    if(!edge || target>=tiles.length-1) continue;
    const tile=tiles[target],prev=tiles[from];
    const {extend,checkpoint}=params(target);
    const limit=Math.min(96-extend,Math.floor(tile.x-prev.x-prev.w-40));
    if(edge.short+2>limit) continue;
    const flag=!tile.checkpoint && tile.kind==='grass' && !base.enemies.some(e=>e.base>=tile.x && e.base<tile.x+tile.w);
    for(const space of [6,20]) {
      const added=Math.min(limit,edge.short+space);
      for(const addFlag of flag?[false,true]:[false]) {
        offer({stage,platform:target,mechanic:'width',extend:extend+added,added,checkpoint:checkpoint || addFlag,addFlag});
      }
    }
  }
  return edits;
}

export function studyLandings({config,recordings},progress) {
  const original=recordings.map(record=>trace(config,record));
  const misses=original.flatMap(run=>run.misses);
  if(!misses.length) return {landings:[],landingIssue:original.some(r=>r.inAir)
    ? '请录到落地或掉落后再试。' : '本组没有可修复的跳跃。请录下起跳到掉落的过程。'};
  const edits=candidates(config,misses);
  if(!edits.length) return {landings:[],landingIssue:'平台延伸空间不足，试试靠近边缘再跳。'};
  const variants=[];
  for(const edit of edits) {
    const next=landingConfig(config,edit);
    const trials=recordings.map((record,i)=>compare(original[i],trace(next,record),edit));
    if(trials.some(t=>!t)) continue;
    const rescued=trials.filter(t=>t.rescued).length;
    if(rescued) variants.push({...edit,trials,rescued});
  }
  if(!variants.length) return {landings:[],landingIssue:'没有能减少失误并保留其他路线的方案。'};
  const cost=o=>o.added ?? Math.abs(o.value-o.previous);
  variants.sort((a,b)=>b.rescued-a.rescued || cost(a)-cost(b));
  const landings=[],counts=new Map();
  for(const [i,candidate] of variants.slice(0,18).entries()) {
    const key=[candidate.stage,candidate.platform,candidate.mechanic,!!candidate.addFlag].join('/');
    if((counts.get(key) || 0)>=2) continue;
    const proof=proveLandings(landingConfig(config,candidate));
    progress?.({stage:'validation',completed:i+1,total:Math.min(18,variants.length)});
    if(proof) {
      counts.set(key,(counts.get(key) || 0)+1);
      landings.push({...candidate,frames:proof.frames});
    }
  }
  return landings.length ? {landings} : {landings,landingIssue:'未能连续通过三关，原作保持不变。'};
}
