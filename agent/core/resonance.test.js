import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {getEngine} from '../../web/src/gameplay/registry.js';
import {directResonance, forgetResonance, readResonance, relayEvent, resonanceSeed} from '../../web/src/gameplay/resonance.js';
import {getTemplate} from '../templates/gameTemplates.js';
import {createAgent} from '../index.js';
import {buildPlayableHtml} from '../export/playableBuilder.js';
import {campaignConfig,creationRule} from '../../shared/campaignDesign.js';
import {probeResonance,createPilot} from './resonanceProbe.js';

const field={width:640,height:400};
function storage(t) {
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const entries=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(k,v)=>entries.set(k,v),getItem:k=>entries.get(k),removeItem:k=>entries.delete(k),
  }});
  t.after(()=>original ? Object.defineProperty(globalThis,'localStorage',original) : delete globalThis.localStorage);
  return entries;
}

test('an actual run creates an adaptive chain, then a different visit restores the stage', t=>{
  const entries=storage(t);
  const engine=getEngine('platformer');
  const config={player:{hp:1}};
  function play(id,previous) {
    const state=engine.init(field,config,id,previous);
    for(let f=0;f<450 && !state.over;f++) engine.update(state,{right:true});
    assert.ok(state.over);
    return state;
  }
  const first=play('cloud');
  assert.equal(first.relay.rule,undefined);
  assert.deepEqual(directResonance(first.relay.memory)[0].rule.chain,['gem']);
  const second=play('cloud');
  assert.equal(second.relay.activeGift,'guard');
  assert.equal(second.relay.clears,1);
  assert.deepEqual(readResonance('cloud','platformer').beacons,[1]);
  const back=engine.init(field,config,'cloud');
  assert.ok(back.hurt>0);
  assert.ok(back.relay.restored);
  const isolated=play(undefined);
  assert.equal(isolated.relay.rule,undefined);
  assert.equal(play(undefined,isolated).relay.clears,1);
  assert.equal(entries.size,1);
  assert.equal(readResonance('other','platformer').runs,0);
  for(let i=0;i<4;i++) play('cloud');
  const memory=readResonance('cloud','platformer');
  assert.equal(memory.history.length,3);
  assert.equal(memory.runs,6);
  assert.ok(forgetResonance('cloud','platformer'));
  assert.equal(readResonance('cloud','platformer').runs,0);
});

test('first and return rewards are stage-specific, and a preview never commits a visit',t=>{
  const saved=storage(t);
  const engine=getEngine('platformer');
  const spec={...resonanceSeed('platformer'),chain:['gem'],returnGift:'bonus'};
  const init=id=>engine.init(field,{player:{hp:1},resonance:spec},id);
  const first=init('sky');
  for(let i=0;i<30;i++) engine.update(first,{right:true});
  assert.equal(first.relay.activeGift,'guard');
  assert.equal(saved.size,0);
  while(!first.over && first.frame<400) engine.update(first,{right:true});
  const back=init('sky');
  for(let i=0;i<30;i++) engine.update(back,{right:true});
  assert.equal(back.relay.activeGift,'bonus');
  assert.equal(back.score-first.score,25);
  const assisted=init('sky');
  assisted.relay.assisted=true;
  for(let i=0;i<400 && !assisted.over;i++) engine.update(assisted,{right:true});
  assert.equal(readResonance('sky','platformer').runs,1);
});

test('chain windows enforce order, repeated prefixes, cooldown and synchronized cues',()=>{
  const resonance={...resonanceSeed('adventure'),chain:['dash','dash','crystal'],span:2,cue:'onButton',motion:'star'};
  const engine=getEngine('adventure');
  const s=engine.init(field,{resonance});
  const emit=(frame,e)=>{s.frame=frame;relayEvent(s,e);};
  emit(1,'dash'); emit(70,'dash'); emit(125,'crystal');
  assert.equal(s.relay.clears,0);
  emit(200,'dash'); emit(265,'dash'); emit(330,'dash'); emit(345,'crystal');
  assert.equal(s.relay.clears,1);
  assert.equal(s.relay.fx.frame,345);
  const cues=[];
  engine.audio(s,{playSfx:k=>cues.push(k)},true);
  engine.audio(s,{playSfx:k=>cues.push(k)},true);
  assert.deepEqual(cues,['onButton']);
  emit(346,'dash'); emit(411,'dash'); emit(419,'crystal');
  assert.equal(s.relay.clears,1);
});

for(const genre of ['adventure','platformer','shooter']) {
  test(genre+' real pilot controls trigger the rule and exports include the same interpreter',async t=>{
    const entries=storage(t);
    const config={...getTemplate(genre).config,resonance:resonanceSeed(genre)};
    const report=probeResonance(genre,config,42);
    assert.ok(report.matched>0);
    assert.deepEqual(probeResonance(genre,config,42),report);
    assert.equal(entries.size,0);
    const {html}=await buildPlayableHtml({id:'source',genre,config});
    assert.match(html,/function withResonance/);
    assert.doesNotThrow(()=>new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]));
  });
}

test('a local agent turn forks a playable design, checks the rule and preserves the original',async()=>{
  const source={id:'g_origin',genre:'adventure',name:'Temple',config:getTemplate('adventure').config,updatedAt:'v1',status:'published'};
  const original=structuredClone(source);
  const drafts=[];
  const agent=createAgent({provider:{apiKey:''},gameService:{
    getById:async id=>source.id===id?source:drafts.find(g=>g.id===id),
    create:async data=>{const copy={id:'g_new',...data};drafts.push(copy);return copy;},
  }});
  const reply=await agent.handleMessage({selectedGameId:source.id,sessionId:'editor',
    message:'创建共鸣分支，冲刺后 4 秒内收集水晶，获得护盾，重访加分，冰蓝星芒'});
  assert.deepEqual(reply.toolTrace.map(r=>r.tool),['forge_resonance','play_test']);
  assert.equal(drafts[0].status,'draft');
  assert.deepEqual(drafts[0].config.resonance,{...resonanceSeed('adventure'),returnGift:'bonus',color:'ice',motion:'star'});
  assert.ok(reply.checks[0].resonance.matched>0);
  assert.equal(reply.checks[0].resonance.hits,0);
  for(const params of [{chain:['kill']},{sourceVersion:'v0',chain:['crystal']}]) {
    const res=await agent.runEditorTool('forge_resonance',{gameId:source.id,...params},'editor');
    assert.equal(res.ok,false);
  }
  assert.equal(drafts.length,1);
  assert.deepEqual(source,original);
});

test('tested changes improve route coverage without persisting a simulated return',t=>{
  const saved=storage(t);
  for(const genre of ['adventure','platformer']) {
    const rule=resonanceSeed(genre);
    const resonance={...rule,chain:[...rule.chain,...rule.chain],span:1,returnGift:'bonus'};
    const config=campaignConfig({genre,resonance});
    const {matched,alternative}=probeResonance(genre,config,42);
    assert.equal(matched,0);
    assert.equal(config.resonance.span,1);
    assert.equal(config.resonance.chain.length,4);
    if(genre==='adventure') assert.equal(alternative.span,3);
    else assert.deepEqual(alternative.chain,rule.chain);
    const next={...config,resonance:{...resonance,chain:alternative.chain,span:alternative.span}};
    const result=probeResonance(genre,next,42);
    assert.equal(result.matched,alternative.matched);
    assert.ok(result.matched>matched);
    const index=result.attempts.findIndex(a=>a.returnFirst!==null);
    const {first,returnFirst,lit}=result.attempts[index];
    const run=createPilot(genre,next,42,index);
    assert.equal(run.advance(first-1).hits,0);
    assert.equal(run.advance(first).hits,1);
    assert.equal(run.state.relay.activeGift,'guard');
    const back=createPilot(genre,next,42,index,lit);
    back.advance(returnFirst);
    assert.equal(back.state.relay.activeGift,'bonus');
  }
  assert.equal(saved.size,0);
});

test('ordinary briefs, titles, genres and sound names do not force a fixed chain',()=>{
  assert.equal(creationRule('platformer','创建一个平台跳跃游戏，收集宝石获得护盾'),undefined);
  assert.equal(creationRule('adventure','创建一个叫「冲刺水晶」的冒险游戏，有护盾'),undefined);
  assert.equal(creationRule('shooter','Create a shooter with a shield and jump sound'),undefined);
  const rule=creationRule('shooter','创建射击游戏，4秒内两次击破获得护盾，重访回血，跳跃音');
  assert.deepEqual(rule.chain,['kill','kill']);
  assert.equal(rule.cue,'onJump');
});

test('visited stages switch combo requirements as well as rewards, without changing other stages',()=>{
  const rule=creationRule('adventure','冲刺后获得护盾，重访冲刺后收集水晶获得加分，共鸣');
  assert.deepEqual(rule.chain,['dash']);
  assert.deepEqual(rule.returnChain,['dash','crystal']);
  const engine=getEngine('adventure');
  const previous={relay:{genre:'adventure',memory:{runs:1,beacons:[1],history:[]}}};
  const state=engine.init(field,{resonance:rule},undefined,previous);
  relayEvent(state,'dash');
  assert.equal(state.relay.clears,0);
  assert.equal(state.relay.progress,1);
  const before=state.score;
  state.frame++;
  relayEvent(state,'crystal');
  assert.equal(state.score-before,50);
  assert.equal(state.relay.clears,1);
  state.level=2;
  state.frame+=100;
  engine.update(state,{});
  assert.equal(state.relay.restored,false);
  relayEvent(state,'dash');
  assert.equal(state.relay.activeGift,'guard');
});

test('each campaign can produce a replayable progression with no world save',async t=>{
  const saved=storage(t);
  const {studyBranches}=await import('./branchStudy.js');
  const {createLane}=await import('../../web/src/gameplay/trials.js');
  const {actionsFor,decodeInput}=await import('../../web/src/gameplay/evolution.js');
  for (const genre of ['shooter','adventure','platformer']) {
    const config=getTemplate(genre).config;
    const actions=actionsFor(genre);
    const source=createLane(genre,{config},42);
    const tape=[];
    for(let i=0;i<600 && !source.state.over && !source.state.won;i++) {
      const mask=genre==='shooter' ? 16 : genre==='adventure' ? 8+(i%85===0?16:0) : 2+(i%54===4?4:0);
      tape.push(mask);
      source.step(decodeInput(actions,mask));
    }
    const data={genre,config,recordings:[{seed:42,tape}]};
    const branches=studyBranches(data);
    assert.ok(branches.length && branches.length<=3,genre);
    assert.deepEqual(branches,studyBranches(data));
    for (const {rule,trials:[trial]} of branches) {
      assert.deepEqual(rule.returnChain.slice(0,-1),rule.chain);
      for (const [beacons,frame,gift] of [[[],trial.first,rule.gift],[trial.lit,trial.returnFirst,rule.returnGift]]) {
        const lane=createLane(genre,{config:{...config,resonance:rule},beacons},42);
        for (const mask of tape.slice(0,frame-1)) lane.step(decodeInput(actions,mask));
        assert.equal(lane.state.relay.clears,0);
        lane.step(decodeInput(actions,tape[frame-1]));
        assert.equal(lane.state.relay.activeGift,gift);
      }
    }
    assert.deepEqual(studyBranches({...data,recordings:[{seed:42,tape:tape.slice(0,1)}]}),[]);
  }
  assert.equal(saved.size,0);
});

test('a shortcut survives an early restart and a new session with the same slot, while practice stays private', t=>{
  const entries=storage(t);
  const engine=getEngine('adventure');
  const config={...getTemplate('adventure').config,resonance:{...resonanceSeed('adventure'),
    chain:['dash'],returnChain:['dash'],gift:'passage',fxDelay:9,cueDelay:14}};
  for(const stage of [1,2,3,4]) {
    const start={...field,practice:{stage}};
    const privateRun=engine.init(start,config);
    engine.update(privateRun,{right:true,shoot:true});
    assert.ok(privateRun.passage);
    assert.equal(entries.size,0);
  }
  const live=engine.init(field,config,'slot');
  const count=live.blocks.length;
  engine.update(live,{right:true,shoot:true});
  assert.equal(live.blocks.length,count-1);
  assert.equal(live.relay.restored,false);
  assert.equal(live.relay.soundAt,15);
  for(let i=0;i<13;i++) engine.update(live,{});
  assert.equal(live.relay.sound,undefined);
  engine.update(live,{});
  assert.equal(live.relay.sound,config.resonance.cue);
  assert.equal(readResonance('slot','adventure').runs,0);
  for(const prior of [live,undefined]) {
    const next=engine.init(field,config,'slot',prior);
    assert.ok(next.relay.restored && next.passage);
    assert.equal(next.blocks.length,count-1);
    assert.equal(next.passage.cell,live.passage.cell);
  }
  assert.equal(engine.init(field,config,'other').blocks.length,count);
  forgetResonance('slot','adventure');
  assert.equal(engine.init(field,config,'slot').blocks.length,count);
});

test('a scoped boss begins with its own action history and restores its beacon only during that fight',t=>{
  storage(t);
  const engine=getEngine('shooter');
  const wave={...resonanceSeed('shooter'),scope:'2.wave',chain:['pulse'],gift:'passage'};
  const boss={...wave,scope:'2.boss',chain:['pulse','graze'],gift:'repair',returnGift:'bonus'};
  const config={...getTemplate('shooter').config,stageRules:{'2.wave':wave,'2.boss':boss}};
  const start={...field,practice:{stage:2,kit:[1]}};
  const s=engine.init(start,config,'slot');
  engine.update(s,{shoot:true});
  assert.equal(s.relay.activeGift,'passage');
  assert.ok(s.corridor);
  s.phase='boss';
  relayEvent(s,'graze');
  assert.equal(s.corridor,null);
  assert.equal(s.relay.clears,1);
  assert.equal(s.relay.progress,0);
  relayEvent(s,'pulse');
  relayEvent(s,'graze');
  assert.equal(s.relay.activeGift,'repair');
  assert.deepEqual(s.relay.lit,['2.wave','2.boss']);

  const fight={...field,practice:{...start.practice,boss:true}};
  const fresh=engine.init(fight,config,'separate');
  engine.update(fresh,{shoot:true});
  relayEvent(fresh,'graze');
  fresh.player.hp=1;
  fresh.hurt=0;
  fresh.shots.push({x:fresh.player.x+17,y:fresh.player.y+17,vx:0,vy:0});
  engine.update(fresh,{});
  assert.ok(fresh.over);
  assert.deepEqual(readResonance('separate','shooter').beacons,['2.boss']);
  assert.equal(engine.init(start,config,'separate').relay.restored,false);
  assert.equal(engine.init(fight,config,'separate').relay.restored,true);
});
