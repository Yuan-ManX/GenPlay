import { recordingScope } from '../../web/src/gameplay/practice.js';
import { proveLandings } from '../../web/src/gameplay/landingPilot.js';
import { branchConfig, prepareRounds, testBranch } from '../../shared/branchReplay.js';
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

export function rankPatterns(rounds) {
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
  return [...groups.values()].sort((a,b)=>rank(b)-rank(a));
}

export function studyBranches({genre,config,recordings,customRule,repairs}) {
  if (!Object.hasOwn(resonanceEvents,genre) || config.resonance?.mode==='off') return [];
  const rounds=prepareRounds(genre,config,recordings);
  if(customRule) {
    const branch=testBranch(genre,config,rounds,customRule,repairs);
    return branch.valid ? [branch] : [];
  }
  const scopes=new Set(recordings.map(r=>recordingScope(genre,r.practice)));
  const scope=scopes.size===1 ? [...scopes][0] : undefined;
  const propose=(pattern,index)=>({...design(pattern,index),...(scope && {scope})});
  const candidates=rankPatterns(rounds).slice(0,9);
  const options=[];
  for (const pattern of candidates) {
    const rule=propose(pattern,options.length);
    const branch=testBranch(genre,config,rounds,rule);
    if(!branch.valid) continue;
    options.push({...branch,observed:pattern.visits,count:pattern.count});
    if(options.length===3) break;
  }
  // Prefer a shortcut only when the recorded route actually crosses it.
  if(genre==='adventure' && !config.phaseRooms) {
    for(const pattern of candidates) {
      const rule={...propose(pattern,0),gift:'passage'};
      const branch=testBranch(genre,config,rounds,rule);
      if(branch.valid && branch.trials.some(t=>t.crossings?.[0].length)) {
        return [branch,...options.slice(0,2)];
      }
    }
  }
  // Recommend a firing lane only if it prevents damage on a real recording.
  if(genre==='shooter' && rounds.some(r=>r.base.hits)) {
    for(const pattern of candidates) {
      const rule={...propose(pattern,0),gift:'passage',returnGift:'passage'};
      const branch=testBranch(genre,config,rounds,rule);
      if(branch.valid && branch.trials.some(t=>t.combat.hits[0]>t.combat.hits[1])) {
        return [branch,...options.slice(0,2)];
      }
    }
  }
  return options;
}

// Try the least invasive fix for each missed jump, favoring timing over
// changes to geometry. Each extra edit must recover another recorded fall.
export function combineLandings({config,recordings},landings,branches) {
  if(!landings?.length || !branches.length) return;
  const rounds=prepareRounds('platformer',config,recordings);
  const candidates=landings.map((edit,id)=>({edit,id})).filter(({edit})=>!edit.addFlag)
    .sort((a,b)=>b.edit.rescued-a.edit.rescued || Number(a.edit.mechanic==='width')-Number(b.edit.mechanic==='width'));
  const options=[];
  for(const [i,{rule}] of branches.entries()) {
    const repairIds=[];
    let best=0;
    for(const {edit,id} of candidates.slice(0,10)) {
      if(repairIds.some(j=>landings[j].stage===edit.stage && landings[j].platform===edit.platform)) continue;
      const selection=[...repairIds,id];
      const branch=testBranch('platformer',config,rounds,rule,selection.map(j=>landings[j]));
      if(!branch.valid) continue;
      const saved=branch.trials.reduce((sum,t)=>sum+t.falls[0]-Math.max(t.falls[1],t.falls[2]),0);
      if(saved<=best) continue;
      best=saved;
      repairIds.push(id);
      options.push({option:i+1,repairIds:selection,saved,branch});
      if(repairIds.length===3) break;
    }
  }
  for(const pick of options.sort((a,b)=>b.saved-a.saved || a.repairIds.length-b.repairIds.length).slice(0,3)) {
    const {repairs,rule}=pick.branch;
    const proof=proveLandings(branchConfig(config,rule,repairs));
    if(!proof) continue;
    for(const repair of repairs) repair.frames=proof.frames;
    return pick;
  }
}
