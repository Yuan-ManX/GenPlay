import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { landingConfig } from '../../shared/landing.js';
import { buildPlayableHtml } from '../export/playableBuilder.js';
import { getTemplate } from '../templates/gameTemplates.js';
import { createLane } from '../../web/src/gameplay/trials.js';
import { landingInput, landingPilot, proveLandings } from '../../web/src/gameplay/landingPilot.js';
import { studyLandings } from './landingStudy.js';

const config=getTemplate('platformer').config;
const record=(seed,second)=>({seed,tape:Array.from({length:192},(_,i)=>i===50 || i===second ? 6:2)});
const recordings=[record(42,112),record(43,124),record(44,134)];
const play=(c,seed=42)=>createLane('platformer',{config:c},seed);
const input=mask=>({right:true,jump:mask===6});

test('repair two short jumps while preserving a third clean run and every other island',()=>{
  const [narrow,flag,wide]=studyLandings({config,recordings}).landings;
  assert.equal(narrow.rescued,2);
  assert.equal(narrow.trials[0].short,52);
  assert.equal(narrow.trials[0].margin,6);
  assert.equal(wide.trials[0].margin,20);
  assert.equal(narrow.addFlag,false);
  assert.equal(flag.addFlag,true);
  const edited=landingConfig(config,narrow);
  assert.deepEqual(landingConfig(edited,narrow),edited);
  const a=play(config),b=play(edited);
  const {platforms:old}=a.state,{platforms:next}=b.state;
  for(const key of ['coins','enemies','finish','gravity','jumpForce','player']) assert.deepEqual(b.state[key],a.state[key]);
  for(const [i,tile] of old.entries()) {
    if(i!==2) assert.deepEqual(next[i],tile);
    else {
      assert.equal(next[i].x+next[i].w,tile.x+tile.w);
      assert.equal(tile.x-next[i].x,58);
    }
  }
  for(const mask of recordings[2].tape) {
    a.step(input(mask)); b.step(input(mask));
    assert.deepEqual(b.state.player,a.state.player);
    assert.equal(b.state.score,a.state.score);
  }
});

test('a new flag changes where the next failed jump retries, without moving the normal flag',()=>{
  const choices=studyLandings({config,recordings}).landings;
  for(const option of choices.slice(0,2)) {
    const lane=play(landingConfig(config,option)),s=lane.state;
    assert.equal(s.platforms[4].checkpoint,true);
    for(const mask of recordings[0].tape) lane.step(input(mask));
    assert.equal(s.checkpoint,option.addFlag ? 2:0);
    for(let i=0;i<80 && !s.falls;i++) lane.step({right:true});
    assert.equal(s.falls,1);
    assert.equal(s.player.ground,s.checkpoint);
    assert.equal(s.player.hp,3);
  }
});

test('no change is proposed for an unfinished fall, a clean crossing or an unplayable course',()=>{
  const early=record(42,112);
  early.tape.length=160;
  assert.match(studyLandings({config,recordings:[early]}).landingIssue,/落地或掉落/);
  assert.match(studyLandings({config,recordings:[record(42,98)]}).landingIssue,/空间不足/);
  assert.deepEqual(studyLandings({config,recordings:[recordings[2]]}).landings,[]);
  const blocked={...config,player:{...config.player,speed:1,jumpForce:2,maxJumps:1}};
  assert.equal(proveLandings(blocked),null);
});

test('the standalone platformer plays the same verified route through the three gates',async()=>{
  const option=studyLandings({config,recordings}).landings.at(-1);
  const next=landingConfig(config,option),run=proveLandings(next);
  const pilot=landingPilot(next,run);
  while(pilot.advance()) { /* stop at the end of the recorded policy */ }
  assert.ok(pilot.state.won);
  assert.equal(pilot.state.frame,option.frames);
  const {html}=await buildPlayableHtml({id:'sky-step',name:'Sky Step',genre:'platformer',config:next});
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const {engine,GAME}=runInNewContext(script.split('  var surface =')[0]+'return {engine,GAME};})()');
  const state=engine.init({width:640,height:400},GAME.config);
  const live=play(next);
  const stages=[];
  for(let i=0;i<run.frames;i++) {
    const level=state.level;
    const keys=landingInput(live.state,run.policy);
    live.step(keys);
    engine.update(state,keys);
    if(level!==state.level || state.won) stages.push(i+1);
  }
  assert.ok(state.won && !state.falls);
  assert.equal(state.score,run.score);
  assert.deepEqual(stages,run.stages);
});
