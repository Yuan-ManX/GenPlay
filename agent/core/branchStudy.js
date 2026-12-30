import { prepareRounds, testBranch } from '../../shared/branchReplay.js';
import { resonanceEvents } from '../../web/src/gameplay/resonance.js';

function design({chain,frames},index) {
  const theme=[
    {gift:'guard',returnGift:'charge',color:'ice',motion:'wave',cue:'onPickup'},
    {gift:'charge',returnGift:'bonus',color:'amber',motion:'star',cue:'onJump'},
    {gift:'repair',returnGift:'guard',color:'jade',motion:'orbit',cue:'onButton'},
  ][index];
  return {...theme,chain:chain.slice(0,-1),returnChain:chain,
    span:Math.max(1,Math.min(8,Math.ceil((frames+12)/60)))};
}

export function studyBranches({genre,config,recordings,customRule}) {
  if (!Object.hasOwn(resonanceEvents,genre) || config.resonance?.mode==='off') return [];
  const rounds=prepareRounds(genre,config,recordings);
  if(customRule) {
    const branch=testBranch(genre,config,rounds,customRule);
    return branch.valid ? [branch] : [];
  }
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
    const branch=testBranch(genre,config,rounds,rule);
    if(!branch.valid) continue;
    options.push({...branch,observed:pattern.visits,count:pattern.count});
    if(options.length===3) break;
  }
  // Prefer a shortcut only when the recorded route actually crosses it.
  if(genre==='adventure' && !config.phaseRooms) {
    for(const pattern of candidates) {
      const rule={...design(pattern,0),gift:'passage'};
      const branch=testBranch(genre,config,rounds,rule);
      if(branch.valid && branch.trials.some(t=>t.crossings?.[0].length)) {
        return [branch,...options.slice(0,2)];
      }
    }
  }
  // Recommend a firing lane only if it prevents damage on a real recording.
  if(genre==='shooter' && rounds.some(r=>r.base.hits)) {
    for(const pattern of candidates) {
      const rule={...design(pattern,0),gift:'passage',returnGift:'passage'};
      const branch=testBranch(genre,config,rounds,rule);
      if(branch.valid && branch.trials.some(t=>t.combat.hits[0]>t.combat.hits[1])) {
        return [branch,...options.slice(0,2)];
      }
    }
  }
  return options;
}
