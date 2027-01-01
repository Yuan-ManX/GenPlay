import test from 'node:test';
import assert from 'node:assert/strict';
import { getTemplate } from '../templates/gameTemplates.js';
import { landingConfig } from '../../shared/landing.js';
import { prepareRounds, testBranch } from '../../shared/branchReplay.js';
import { proveLandings } from '../../web/src/gameplay/landingPilot.js';
import { createLane } from '../../web/src/gameplay/trials.js';
import { practiceStart } from '../../web/src/gameplay/practice.js';
import { adaptPattern } from '../../web/src/gameplay/rulePatterns.js';
import { resonanceSeed, scenePoint, cueStrength } from '../../web/src/gameplay/resonance.js';
import { studyLandings } from './landingStudy.js';
import { studyBranches } from './branchStudy.js';

const jumps=(length,taps,stop=()=>false)=>Array.from({length},(_,i)=>
  (stop(i)?0:2)+(taps.includes(i)?4:0));
const recordings=[
  {seed:42,practice:{stage:2},tape:jumps(132,[53])},
  {seed:43,practice:{stage:3},tape:jumps(234,[63,155,184],i=>i>=110 && i<=142)},
  {seed:44,tape:jumps(455,[50,76,124,150,209,235,286,312],i=>i===359 || i===360)},
];

test('three rehearsal starts compose into one playable route without changing the base physics',()=>{
  const original=getTemplate('platformer').config;
  let config=structuredClone(original);
  for(const [i,mechanic] of ['lift','crumble','spring'].entries()) {
    const {landings}=studyLandings({config,recordings});
    const option=landings.find(o=>o.mechanic===mechanic);
    assert.ok(option,mechanic);
    const trial=option.trials[i];
    assert.ok(trial.rescued && trial.margin>0 && trial.before.falls===1 && trial.after.falls===0);
    assert.ok(option.trials.every((t,j)=>i===j || t.before.falls===t.after.falls));
    config=landingConfig(config,option);
  }
  assert.equal(config.platform.landings['2.1'].lift,-12);
  assert.equal(config.platform.landings['3.1'].crumble,56);
  assert.equal(config.platform.landings[4].spring,126);
  assert.deepEqual(config.player,original.player);
  assert.equal(original.platform.landings,undefined);
  assert.equal(proveLandings(config).stages.length,3);
  assert.deepEqual(studyLandings({config,recordings}).landings,[]);
});

test('staying alive until the recording stops on a crumbling ledge does not prove a recovery',()=>{
  const config=getTemplate('platformer').config;
  const recording={...recordings[1],tape:recordings[1].tape.slice(0,226)};
  assert.deepEqual(studyLandings({config,recordings:[recording]}).landings,[]);
});

test('wave and boss rehearsals use actual refits and compare hits and kills on identical inputs',()=>{
  const config=getTemplate('shooter').config;
  assert.equal(practiceStart('shooter',config,{stage:1}),undefined);
  assert.throws(()=>practiceStart('shooter',config,{stage:2,kit:[]}));
  for(const boss of [false,true]) {
    const practice=practiceStart('shooter',config,{stage:2,kit:[0],boss});
    const {state}=createLane('shooter',{config,practice},42);
    assert.equal(state.wings,1);
    assert.equal(state.phase,boss?'boss':'wave');
    const tape=Array(580).fill(0);
    tape[0]=16;
    const [branch]=studyBranches({genre:'shooter',config,recordings:[{practice,seed:42,tape}]});
    assert.equal(branch.rule.gift,'passage');
    const [{combat,first,returnFirst}]=branch.trials;
    assert.ok(first && returnFirst && combat.intercepted>0);
    assert.ok(combat.hits[1]<combat.hits[0] && combat.kills[1]>=combat.kills[0]);
  }
  const {state}=createLane('shooter',{config},42);
  assert.equal(state.level,1);
  assert.equal(state.wings,0);
});

test('a pattern maps actions across games and must trigger again under the new inputs',()=>{
  const config=getTemplate('adventure').config;
  const source={genre:'platformer',rule:{...resonanceSeed('platformer'),chain:['jump'],
    returnChain:['jump'],gift:'passage',fxDelay:9,cueDelay:14}};
  const rule=adaptPattern(source,'adventure');
  assert.deepEqual(rule.chain,['dash']);
  assert.equal(rule.cueDelay,14);
  assert.deepEqual(adaptPattern(source,'shooter').chain,['pulse']);
  const rounds=prepareRounds('adventure',config,[{seed:42,practice:{stage:3},tape:[24,...Array(50).fill(8)]}]);
  const branch=testBranch('adventure',config,rounds,rule);
  assert.ok(branch.valid);
  assert.deepEqual(branch.trials[0].paths,[3]);
  assert.deepEqual(branch.trials[0].triggers,[[1],[1]]);
  assert.equal(testBranch('adventure',config,rounds,{...rule,returnChain:['dash','dash']}).valid,false);
  assert.equal(adaptPattern({...source,rule:{...source.rule,chain:['flag']}},'adventure'),null);
});

test('a detour must cross the arch to be recommended and can earn its reward once per visit',()=>{
  const config=getTemplate('adventure').config;
  const tape=Array.from({length:124},(_,i)=>i===0?24:i<38?8:i<65?1:i===65?18:i<80?2:0);
  const study=tape=>studyBranches({genre:'adventure',config,recordings:[{seed:42,tape}]});
  assert.ok(!study(tape.slice(0,66)).some(b=>b.rule.gift==='passage'));
  const [chosen]=study(tape);
  assert.equal(chosen.rule.gift,'passage');
  assert.deepEqual(chosen.trials[0].crossings,[[71],[71]]);
  const lane=createLane('adventure',{config:{...config,resonance:chosen.rule}},42);
  const {inputs}=prepareRounds('adventure',config,[{seed:42,tape}])[0];
  for(const input of inputs.slice(0,70)) lane.step(input);
  const before=lane.state.score;
  lane.step(inputs[70]);
  assert.equal(lane.state.score,before+25);
  assert.ok(lane.state.enemies.every(e=>e.stun>=120));
  for(const input of inputs.slice(71)) lane.step(input);
  assert.equal(lane.state.score,before+25);
});

test('actor and camera timing changes neither collisions nor scores, and scene taps undo the lens',()=>{
  for(const [genre,event] of [['adventure','dash'],['platformer','jump'],['shooter','pulse']]) {
    const config=getTemplate(genre).config;
    const resonance={...resonanceSeed(genre),chain:[event]};
    const practice=genre==='shooter' ? {stage:2,kit:[0]} : undefined;
    const lane=patch=>createLane(genre,{practice,config:{...config,resonance:{...resonance,...patch}}},42);
    const base=lane({}),cut=lane({actorDelay:2,cameraDelay:5});
    for(let i=0;i<80;i++) {
      const keys={right:true,jump:i===0,shoot:i===0};
      base.step(keys);
      cut.step(keys);
      assert.deepEqual(cut.state.player,base.state.player);
      assert.equal(cut.state.score,base.state.score);
      if(i===14) assert.equal(cueStrength(cut.state,'actorDelay'),1);
      if(i===17) {
        assert.equal(cueStrength(cut.state,'cameraDelay'),1);
        assert.deepEqual(scenePoint(cut.state,423.5,303.5),[420,300]);
        assert.deepEqual(scenePoint({...cut.state,reducedMotion:true},420,300),[420,300]);
      }
    }
  }
});

test('the untouched rule cannot provide evidence for a different room or phase',()=>{
  const genre='adventure';
  const base={...resonanceSeed(genre),chain:['dash'],returnChain:['dash']};
  const config={...getTemplate(genre).config,resonance:base};
  const rounds=prepareRounds(genre,config,[{seed:42,practice:{stage:3},tape:[24,...Array(40).fill(8)]}]);
  const wrong=testBranch(genre,config,rounds,{...base,gift:'passage',scope:'2'});
  assert.equal(wrong.valid,false);
  assert.equal(wrong.trials[0].first,null);
  assert.equal(wrong.trials[0].returnFirst,null);
  const damaged=testBranch(genre,config,rounds,{...base,gift:'passage',scope:'3'});
  assert.equal(damaged.trials[0].first,1);
  assert.equal(damaged.trials[0].worse,true);
  assert.equal(damaged.valid,false);
  const safe=prepareRounds(genre,config,[{seed:42,practice:{stage:3},tape:[24,8]}]);
  const right=testBranch(genre,config,safe,{...base,gift:'passage',scope:'3'});
  assert.equal(right.valid,true);
  assert.deepEqual(right.trials[0].paths,[3]);
});

test('a combined plan must preserve every repaired landing with the final lift phase',()=>{
  const config=getTemplate('platformer').config;
  const {landings}=studyLandings({config,recordings});
  const edits=['lift','spring','crumble'].map(kind=>landings.find(r=>r.mechanic===kind));
  const rounds=prepareRounds('platformer',config,recordings);
  const rule={...resonanceSeed('platformer'),chain:['jump'],returnChain:['jump'],gift:'guard',returnGift:'guard'};
  const chosen=testBranch('platformer',config,rounds,rule,edits);
  assert.equal(chosen.valid,true);
  const conflicting={...edits[0],value:60};
  const result=testBranch('platformer',config,rounds,rule,[conflicting,edits[1],edits[2]]);
  assert.equal(result.valid,false);
  assert.equal(result.repairs,null);
});
