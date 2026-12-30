import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateSprint, sprintConfig, validSprint } from './sprint.js';
import { sprintPilot, verifySprint } from './sprintPilot.js';
import { createLane } from './trials.js';
import { makeCompanion } from './companion.js';
import { buildPlayableHtml } from '../../../agent/export/playableBuilder.js';

test('full sprint drivers collect every cell across different speeds and input delays',()=>{
  for(const speed of [1,2.5,3.2,6,10]) for(const beat of [32,45,64]) {
    const track=generateSprint(4399,'midnight',beat);
    assert.deepEqual(track,generateSprint(4399,'midnight',beat));
    assert.ok(validSprint(track));
    const config=sprintConfig({obstacle:{speed},player:{lanes:5}},track);
    const proof=verifySprint(config);
    assert.equal(proof.perfect,3);
    assert.deepEqual(proof.runs.map(r=>r.lag),[0,5,10]);
    assert.ok(proof.runs.every(r=>r.won && !r.saves));
    assert.deepEqual(verifySprint({...config,companion:makeCompanion()}),proof);
  }
});

test('three cells protect exactly one row of traffic, including its trailing edge',()=>{
  const track=generateSprint();
  track.rows.fill('#*.');
  track.rows[3]=track.rows[4]='*##';
  const lane=sprintPilot(sprintConfig({},track));
  for(let i=0;i<90;i++) lane.step({});
  assert.equal(lane.state.frame,0);
  lane.step({shoot:true});
  while (!lane.state.over) lane.step({});
  assert.equal(lane.state.saves,1);
  assert.equal(lane.state.collected,3);
  assert.equal(lane.state.crash,4);
  assert.equal(lane.state.charge,0);
  assert.equal(lane.state.frame,lane.state.timing.first+4*lane.state.timing.interval);
});

test('invalid course rows fall back to endless driving, captures and seeds are deterministic',()=>{
  const track=generateSprint(9);
  track.rows[1]='*..';
  assert.ok(!validSprint(track));
  const lanes=[{}, {sprint:track}].map(config=>createLane('racing',{config},42));
  for(const lane of lanes) {
    assert.equal(lane.state.course,null);
    for(let i=0;i<300;i++) lane.step({left:i===0});
  }
  assert.deepEqual(lanes[0].report(),lanes[1].report());
  assert.equal(lanes[0].state.frame,130);
});

test('the offline driver includes the same render and simulation code',async()=>{
  const game={id:'track',genre:'racing',config:sprintConfig({companion:makeCompanion()},generateSprint())};
  const {html}=await buildPlayableHtml(game);
  assert.match(html,/function drawHighway/);
  assert.match(html,/function advanceSprint/);
  assert.match(html,/function drawCompanion/);
  for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(()=>new Function(match[1]));
});
