import { islandKey, landingConfig } from '../../shared/landing.js';
import { createLane } from '../../web/src/gameplay/trials.js';
import { traceLanding, compareLanding } from '../../shared/landingReplay.js';
import { proveLandings } from '../../web/src/gameplay/landingPilot.js';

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
  const original=recordings.map(record=>traceLanding(config,record));
  const misses=original.flatMap(run=>run.misses);
  if(!misses.length) return {landings:[],landingIssue:original.some(r=>r.inAir)
    ? '请录到落地或掉落后再试。' : '本组没有可修复的跳跃。请录下起跳到掉落的过程。'};
  const edits=candidates(config,misses);
  if(!edits.length) return {landings:[],landingIssue:'平台延伸空间不足，试试靠近边缘再跳。'};
  const variants=[];
  for(const edit of edits) {
    const next=landingConfig(config,edit);
    const trials=recordings.map((record,i)=>compareLanding(original[i],traceLanding(next,record),edit));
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
