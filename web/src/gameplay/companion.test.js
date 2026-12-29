import test from 'node:test';
import assert from 'node:assert/strict';
import { companionGenres, isCompanion, makeCompanion, samplePose } from './companion.js';
import { createLane, demoInput } from './trials.js';
import { getEngine } from './registry.js';
import { checkGameplay } from '../../../agent/tools/playTest.js';

const field={width:640,height:400};

test('retiming preserves authored poses and interpolation anchors',()=>{
  const spec=makeCompanion('bloom','snappy');
  assert.ok(isCompanion(spec));
  const clip=spec.clips.score;
  for (const {at,...pose} of clip.keys) assert.deepEqual(samplePose(clip,at),pose);
  clip.ease='linear';
  assert.equal(samplePose(clip,6).glow,(clip.keys[0].glow+clip.keys[1].glow)/2);
  clip.keys[2].at=clip.keys[1].at;
  assert.equal(isCompanion(spec),false);
});

test('action, score and damage interrupt lower priority motion and return to idle',()=>{
  const engine=getEngine('adventure');
  const state=engine.init(field,{companion:makeCompanion()});
  const actor=state.companion;
  engine.update(state,{shoot:true,right:true});
  assert.equal(actor.mode,'action');
  state.score++;
  engine.update(state,{});
  assert.equal(actor.mode,'score');
  state.player.hp--;
  engine.update(state,{});
  assert.equal(actor.mode,'hurt');
  for (let i=0;i<36;i++) engine.update(state,{});
  assert.equal(actor.mode,'idle');
  assert.deepEqual(actor.first,{idle:0,action:1,score:2,hurt:3});
  assert.deepEqual(actor.counts,{idle:2,action:1,score:1,hurt:1});
});

test('a companion leaves seeded input, clock, progress and gameplay unchanged across all seven engines',()=>{
  for (const genre of companionGenres) {
    const plain=createLane(genre,{config:{}},87);
    const animated=createLane(genre,{config:{companion:makeCompanion()}},87);
    for (let frame=0;frame<220;frame++) {
      const input=demoInput(genre,frame);
      plain.step(input);
      animated.step(input);
    }
    const {companion,...state}=animated.state;
    assert.ok(companion.ticks>0,genre);
    assert.ok(Number.isFinite(companion.x+companion.y),genre);
    assert.deepEqual(state,plain.state,genre);
  }
});

test('the automated paddle player launches the ball and reports measured reactions',async ()=>{
  const game={genre:'breakout',config:{companion:makeCompanion()}};
  const result=await checkGameplay(game,4,42);
  assert.equal(result.companion.first.action,1);
  assert.equal(result.companion.first.score,result.firstScoreFrame);
  assert.ok(result.companion.counts.score>0);
});
