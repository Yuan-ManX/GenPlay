import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { createAgent } from '../index.js';
import { buildPlayableHtml } from '../export/playableBuilder.js';
import { createJourney } from '../../web/src/gameplay/journey.js';
import engine, { weaveConfig, weaveMemory, weaveNote } from '../../web/src/gameplay/weave.js';

const canvas = { width:640, height:400 };
const route = [[17,60],[48,38],[82,72]];
function navigate(s, target) {
  engine.onPointer(s, target.x, target.y);
  for (let i=0; i<200 && s.target && !s.over; i++) engine.update(s, {});
}

test('weave validates declarative scores, bounds route size and copies nested values', () => {
  const input = { route: [[-20,1],[50,50],[95,99],null], voice:'__proto__', tempo:990,
    rules: [{when:'light', then:'score'}, {when:'beat',then:'unknown'}], motion:'burst' };
  const spec = weaveConfig(input);
  assert.deepEqual(spec.route, [[6,15],[50,50],[94,82]]);
  assert.equal(spec.tempo, 160);
  assert.equal(spec.voice, 'bell');
  assert.equal(spec.motion, 'burst');
  assert.equal(spec.rules.length, 1);
  spec.rules[0].then = 'shield';
  assert.equal(input.rules[0].then, 'score');
  assert.equal(weaveConfig({ route:Array(50).fill([40,50]) }).route.length, 12);
  assert.equal(weaveConfig({ rules:[] }).rules.length, 0);
  assert.equal(weaveConfig({ route:[null,1] }).route.length, 8);
});

test('journeys ignore idle frames and finished rounds, keep bends and use input timing', () => {
  const j = createJourney();
  const s = { W:640,H:400,player:{x:64,y:120} };
  for(let i=0;i<100;i++) j.step(s,{});
  assert.deepEqual(j.snapshot(), { count:0 });
  for (const [x,y] of [[64,120],[480,120],[480,280],[128,280]]) {
    s.player = {x,y};
    assert.ok(j.step(s,{right:true}));
    for (let i=0;i<59;i++) j.step(s,{});
  }
  const snapshot = j.snapshot();
  assert.equal(snapshot.turns, 2);
  assert.equal(snapshot.goal, 'open');
  assert.equal(snapshot.tempo, 60);
  assert.deepEqual(snapshot.rules[1], {when:'beat',then:'slow'});
  assert.equal(j.tap({over:true},320,200), false);
  for(let i=0;i<90;i++) j.tap(s, i%2 ? 350 : 100, i%3 ? 90 : 280);
  assert.equal(j.snapshot().count,48);
  assert.equal(j.snapshot().route.length,12);
  assert.equal(j.snapshot().tempo,160);
  assert.equal(j.snapshot().rules[1].then,'shield');
  assert.deepEqual(snapshot.route, [[10,30],[75,30],[75,70],[20,70]]);
});

test('clicks light notes in order, trigger rules and emit the score in the chosen voice', () => {
  const s = engine.init(canvas,{ weave:{route, voice:'reed', rules:[{when:'light',then:'score'}]} });
  for(let i=0;i<100;i++) engine.update(s,{});
  assert.equal(s.frame,0);
  s.player.invincible = true;
  navigate(s,s.lights[2]);
  assert.equal(s.count,0);
  const notes = [];
  for (const l of s.lights) {
    navigate(s,l);
    engine.audio(s, {playNote:(note,voice,soft) => { if (!soft) notes.push([note,voice]); }});
  }
  assert.deepEqual(notes, route.map(([,y])=>[weaveNote(y),'reed']));
  assert.equal(s.sounds.length,0);
  assert.equal(s.solved,true);
  assert.equal(s.score,45);
  engine.update(s,{});
  assert.equal(s.memory.runs,1);
  const open = engine.init(canvas,{ weave:{route,goal:'open'} });
  navigate(open,open.lights[2]);
  assert.equal(open.count,1);
});

test('world memory is local per work and earned through completed rounds only', t => {
  const old = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{
    getItem:k=>data.get(k) ?? null, setItem:(k,v)=>data.set(k,v),
  } });
  t.after(() => {
    if (old) Object.defineProperty(globalThis,'localStorage',old);
    else delete globalThis.localStorage;
  });
  const start = id => engine.init(canvas,{weave:{route,tempo:120}},id);
  for (let n=0;n<3;n++) {
    const s = start('harbor');
    s.player.invincible = true;
    if (n===0) {
      navigate(s,s.friend);
      assert.equal(s.rescued,true);
      assert.equal(data.size,0);
    } else assert.ok(s.rescued && s.shield > 0);
    for (const l of s.lights) navigate(s,l);
    assert.equal(s.solved,true);
  }
  assert.deepEqual(weaveMemory('harbor'),{runs:3,wins:3,rescued:true,lastWin:true});
  assert.equal(start('other').rescued,false);
  const beacon = start('harbor');
  assert.match(beacon.line,/灯塔/);
  for(let i=0;i<240;i++) engine.update(beacon,{left:true});
  assert.equal(beacon.hazards.length,0);
  const lost = start('other');
  lost.player.hp = 0;
  engine.update(lost,{left:true});
  assert.equal(lost.won,false);
  const next = start('other');
  for(let i=0;i<120;i++) engine.update(next,{left:true});
  assert.equal(next.hazards.length,0);
  const simulation = start();
  simulation.player.hp = 0;
  engine.update(simulation,{left:true});
  assert.equal(data.size,2);
  data.set('genplay:weave:other','broken');
  assert.equal(start('other').memory.runs,0);
});

test('dash, beat and impact rules respect cooldowns and the survival timer', () => {
  const s = engine.init(canvas,{weave:{goal:'survive',tempo:120,rules:[
    {when:'hit',then:'clear'}, {when:'dash',then:'score'}, {when:'beat',then:'slow'},
  ]}});
  s.hazards = [{...s.player,vy:0},{x:600,y:120,vy:0}];
  engine.update(s,{left:true});
  assert.equal(s.player.hp,2);
  assert.equal(s.hazards.length,0);
  s.player.invincible = true;
  while(s.frame<120) engine.update(s,{shoot:true});
  assert.equal(s.score,5);
  assert.equal(s.slow,120);
  while(s.frame<1199) engine.update(s,{});
  assert.equal(s.over,false);
  engine.update(s,{});
  assert.equal(s.solved,true);
});

test('offline chat creates an independent playable score and automatically tests it', async () => {
  let game;
  const agent = createAgent({gameService:{
    create:async g=>game={...g,id:'g_weave'}, getById:async id=>id===game?.id ? game : null,
  }});
  agent.provider.apiKey = '';
  const result = await agent.handleMessage({sessionId:'sky',message:'创建织境「晨光」，晚霞，120 BPM，芦笛，星芒，冲刺吸引星点'});
  assert.deepEqual(result.toolTrace.map(t=>t.tool),['weave_world','play_test']);
  assert.equal(result.currentGameId,game.id);
  assert.equal(game.name,'晨光');
  assert.equal(game.status,'draft');
  assert.deepEqual(game.config.weave,weaveConfig({tempo:120,sky:'dusk',voice:'reed',motion:'burst',rules:[{when:'dash',then:'pull'}]}));
  const output = await buildPlayableHtml(game);
  assert.equal(output.genre,'weave');
  assert.match(output.html,/点击星点自动前往/);
  assert.match(output.html,/engine.init\(canvas, GAME.config \|\| {}, GAME.id, state\)/);
  const script = output.html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(()=>new Script(script));
});
