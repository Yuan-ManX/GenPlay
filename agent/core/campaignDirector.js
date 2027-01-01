import { landingConfig, landingParams } from '../../shared/landing.js';
import { reviewRepairs } from '../../shared/landingReplay.js';
import { proveLandings } from '../../web/src/gameplay/landingPilot.js';
import { baseline, prepareRounds, compareScene } from '../../shared/branchReplay.js';
import { scoutRoute, routeScope } from '../../shared/campaignRoutes.js';
import { practiceStages } from '../../web/src/gameplay/practice.js';
import { withCampaignRule } from '../../web/src/gameplay/resonance.js';
import { rankPatterns } from './branchStudy.js';

function groupsFor(genre,config,recordings,seed) {
  if(recordings) {
    const rows=prepareRounds(genre,config,recordings);
    return Object.entries(Object.groupBy(rows,row=>routeScope(genre,row.practice)));
  }
  const scopes=practiceStages(genre,config).flatMap((_,i)=>genre==='shooter'
    ? [i+1+'.wave',i+1+'.boss'] : [String(i+1)]);
  return scopes.map((scope,i)=>[scope,[0,1,2].map(index=>
    baseline(genre,config,scoutRoute(genre,config,scope,(seed+i*17+index)>>>0,index)))]);
}

// The first visit teaches part of a sequence. On return the player finishes
// it. A sparse recording can still teach a single observed action.
function proposals(genre,scope,rounds) {
  const patterns=rankPatterns(rounds);
  const singles=new Map();
  for(const {base} of rounds) for(const {chain} of Object.values(base.stats)) {
    if(chain.length===1) singles.set(chain[0],{chain,frames:0});
  }
  const level=Number(scope[0]);
  const boss=scope.endsWith('.boss');
  const sequence=[...patterns.slice(0,4),...singles.values()];
  const candidates=[];
  for(const {chain,frames} of sequence) {
    const short=chain.length>1 ? chain.slice(0,-1) : chain;
    const span=Math.min(8,Math.max(1,Math.ceil((frames+12)/60)));
    const gift=boss ? 'passage' : genre==='adventure' ? 'passage' :
      (genre==='platformer' ? ['guard','passage','charge'] : ['guard','charge','repair'])[level-1];
    candidates.push(
      {scope,chain:short,returnChain:chain,span,gift,returnGift:boss?'passage':'charge',
        motion:'wave',color:boss?'rose':'ice',cue:'onPickup',actorDelay:0,fxDelay:4,cueDelay:2},
      {scope,chain,returnChain:chain,span,gift:'bonus',returnGift:'guard',
        motion:'star',color:'amber',cue:'onJump',cameraDelay:3,fxDelay:0,cueDelay:4});
  }
  return candidates;
}

function measure(genre,config,rounds,rule) {
  const trials=compareScene(genre,config,rounds,rule.scope);
  const hits=trials.filter(t=>t.returnFirst!=null);
  if(!hits.length || trials.some(t=>t.worse)) return;
  const sample=hits.find(t=>t.combat?.hits[0]>t.combat?.hits[1] || t.crossings?.[0].length) || hits[0];
  const runs=trials.map(({seed,pilot,practice,first,returnFirst,lit,paths,combat,falls})=>
    ({seed,pilot,practice,first,returnFirst,lit,paths,combat,falls}));
  const prevented=trials.reduce((n,t)=>n+(t.combat ? t.combat.hits[0]-t.combat.hits[1] :
    t.falls ? t.falls[0]-Math.max(t.falls[1],t.falls[2]) : t.crossings?.[0].length || 0),0);
  return {rule,matched:hits.length,total:trials.length,prevented,crossed:trials.some(t=>t.crossed),
    runs,highlight:trials.indexOf(sample)};
}

function shortlist(genre,config,scope,rounds) {
  const assisted=[],precision=[];
  for(const rule of proposals(genre,scope,rounds)) {
    const row=measure(genre,withCampaignRule(config,rule),rounds,rule);
    if(!row) continue;
    (rule.gift==='bonus' ? precision : assisted).push(row);
    if(assisted.length>=3 && precision.length>=3) break;
  }
  const supportRank=r=>r.prevented*20+r.matched*5+new Set(r.rule.returnChain).size;
  const masteryRank=r=>r.rule.chain.length+new Set(r.rule.chain).size*2+r.matched;
  const best=(rows,rank)=>rows.sort((a,b)=>rank(b)-rank(a))[0];
  return [best(assisted,supportRank),best(precision,masteryRank)].filter(Boolean);
}

// Up to three stages and two options per stage. Keep a set of switches
// where every reachable combination also finishes the whole campaign.
function platformRoutes(base,layout,scenes,repairs,recordings) {
  const proofs=new Map();
  const rounds=repairs && prepareRounds('platformer',base,recordings);
  const variants=scenes.reduce((all,s)=>all.flatMap(rows=>s.choices.map(row=>[...rows,row])),[[]]);
  for(const rows of variants) {
    const config=rows.map(row=>row.rule).reduce(withCampaignRule,layout);
    const run=proveLandings(config);
    if(!run) continue;
    if(repairs) {
      const trials=rounds.map(r=>compareScene('platformer',config,[r],routeScope('platformer',r.practice))[0]);
      if(!reviewRepairs(base,config,rounds,repairs,trials)) continue;
    }
    const key=rows.map((row,i)=>scenes[i].choices.indexOf(row)).join('');
    proofs.set(key,run);
  }
  if(!proofs.size) return;
  const first=proofs.keys().next().value;
  let keys=[first];
  for(const [i,scene] of scenes.entries()) {
    const other=keys.map(key=>key.slice(0,i)+(1-Number(key[i]))+key.slice(i+1));
    if(other.every(key=>proofs.has(key))) {
      keys.push(...other);
      scene.selected=Number(first[i]);
    } else scene.choices=[scene.choices[Number(first[i])]];
  }
  return Object.fromEntries(keys.map(key=>[
    scenes.map((s,i)=>s.choices.length===1 ? 0 : key[i]).join(''),proofs.get(key),
  ]));
}

export function directCampaign(args,progress) {
  const {genre,config,recordings,seed=42,repairs}=args;
  if(!practiceStages(genre,config).length || config.resonance?.mode==='off') return;
  if(recordings && new Set(recordings.map(r=>routeScope(genre,r.practice))).size<2) return;
  const groups=groupsFor(genre,config,recordings,seed);
  const layout=repairs ? repairs.reduce(landingConfig,config) : config;
  const scenes=[],preserved=[],unmatched=[];
  for(const [scope,rounds] of groups) {
    if(config.stageRules?.[scope] || config.stageRules?.[scope[0]]) preserved.push(scope);
    else {
      const choices=shortlist(genre,layout,scope,rounds);
      if(!choices.length) unmatched.push(scope);
      else scenes.push({scope,choices,selected:0});
    }
    progress?.({stage:'campaign',completed:scenes.length+preserved.length+unmatched.length,total:groups.length});
  }
  if(!scenes.length || (recordings && scenes.length<2)) return;
  // Validate the complete mix. A run can cross a room boundary during its
  // recording. In that case keep the measured mix together, never combine
  // independently scored alternatives using evidence from a different run.
  const combined=scenes.map(s=>s.choices[0].rule).reduce(withCampaignRule,layout);
  let linked=false;
  for(const [scope,rounds] of groups) {
    const scene=scenes.find(s=>s.scope===scope);
    if(!scene) {
      const check=compareScene(genre,combined,rounds,scope);
      if(check.some(t=>t.worse)) return;
      linked ||= check.some(t=>t.crossed);
      continue;
    }
    const verified=measure(genre,combined,rounds,scene.choices[0].rule);
    if(!verified) return;
    scene.choices[0]=verified;
    linked ||= verified.crossed;
    scene.choices=scene.choices.filter((row,i)=>!i || !row.crossed);
  }
  if(linked) for(const scene of scenes) scene.choices.length=1;
  const campaign={genre,recorded:!!recordings,scenes,preserved,unmatched,linked,phaseRooms:!!config.phaseRooms};
  if(genre==='platformer') {
    campaign.routes=platformRoutes(config,layout,scenes,repairs,recordings);
    if(!campaign.routes) return;
    if(repairs) campaign.repairs=repairs.map(landingParams);
  }
  return campaign;
}
