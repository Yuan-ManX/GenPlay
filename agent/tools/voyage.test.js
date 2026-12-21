import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { createAgent } from '../index.js';
import { buildPlayableHtml } from '../export/playableBuilder.js';
import { weaveWorldTool } from './weaveWorld.js';
import engine, { weaveBranch, weaveChapters, weaveConfig, weaveDestination } from '../../web/src/gameplay/weave.js';

const canvas = {width:640, height:400};
const weave = weaveConfig({route:[[24,65],[44,62],[70,72]]});
const voyage = ['win','signal','loss'].map(gate=>weaveBranch(weave,0,gate));
const config = {weave,voyage};
const start = (prior, index=0) => engine.init(canvas,config,undefined,prior,index);

function collect(s, signal=false) {
  for (const p of [...(signal ? [s.friend] : []),...s.lights]) {
    engine.onPointer(s,p.x,p.y);
    for(let f=0; f<220 && s.target && !s.over; f++) engine.update(s,{});
  }
  assert.equal(s.won,true);
}

test('signal visits branch independently of permanent companion progress', () => {
  const s = start();
  collect(s,true);
  assert.equal(s.nextTitle,'回声群岛');
  const island = start(s);
  assert.equal(island.spec.goal,'open');
  assert.equal(island.rescued,true);
  assert.equal(island.shield,180);
  collect(island);
  const returning = start(island);
  assert.equal(returning.chapter,0);
  assert.equal(returning.beacon,true);
  assert.equal(returning.signal,false);
  collect(returning);
  assert.equal(returning.nextTitle,'逆潮峡');
  assert.equal(start(returning).spec.tempo,115);
  assert.equal(start().memory.runs,0);
});

test('collision routes to shelter, failed leaf retries, trial can start at any chapter', () => {
  const s = start();
  s.player.hp = 1;
  s.hazards.push({ x:s.player.x,y:s.player.y,vy:0 });
  engine.update(s,{left:true});
  assert.equal(s.won,false);
  assert.equal(s.nextTitle,'避风湾');
  assert.equal(start(s).spec.goal,'survive');
  assert.equal(start(null,3).title,'避风湾');
  assert.equal(weaveDestination(s.chapters,3,false,false),3);
  assert.equal(weaveDestination(s.chapters,3,true,false),0);
  assert.equal(start(null,10).chapter,0);
});

test('reload resumes the new chapter only for the same game, stale chapters recover', t => {
  const old = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{
    getItem:k=>data.get(k) ?? null, setItem:(k,v)=>data.set(k,v),
  } });
  t.after(() => {
    if (old) Object.defineProperty(globalThis,'localStorage',old);
    else delete globalThis.localStorage;
  });
  const s = engine.init(canvas,config,'g_first');
  collect(s,true);
  assert.equal(engine.init(canvas,config,'g_first').chapter,2);
  assert.equal(engine.init(canvas,config,'g_second').chapter,0);
  assert.equal(engine.init(canvas,{weave},'g_first').chapter,0);
  assert.equal(data.size,1);
  const saved = JSON.parse(data.get('genplay:weave:g_first'));
  assert.deepEqual(Object.keys(saved).sort(),['chapter','lastWin','rescued','runs','wins']);
});

test('tree has bounded depth, unique exits, valid ancestry and no cycles', async () => {
  const child = weaveBranch(weave,2,'loss');
  const tree = weaveChapters({weave,voyage:[...voyage,child]});
  assert.equal(weaveDestination(tree,2,false,true),4);
  const tool = weaveWorldTool({gameService:{create:()=>assert.fail('invalid graph was saved')}});
  for (const bad of [[child],[voyage[0],voyage[0]],[{...child,parent:0,gate:'unknown'}],
    [{...child,parent:-1}],Array.from({length:9},(_,parent)=>({...child,parent}))]) {
    assert.equal(weaveChapters({weave,voyage:bad}),null);
    assert.equal((await tool.execute({voyage:bad})).ok,false);
    assert.equal(engine.init(canvas,{weave,voyage:bad}).chapters.length,1);
  }
});

test('agent checks every chapter and exports the same graph without lineage', async () => {
  const games = [];
  const gameService = {
    create:async g=>{ const game={...g,id:'g_'+games.length}; games.push(game); return game; },
    getById:async id=>games.find(g=>g.id===id),
  };
  const agent = createAgent({gameService});
  agent.provider.apiKey = '';
  const result = await agent.handleMessage({sessionId:'branch',message:'创建织境《星灯渡口》，分支航路，点亮获得护盾'});
  assert.equal(result.playtest.voyage.length,5);
  assert.ok(result.playtest.voyage.every(v=>v.reached));
  assert.deepEqual(result.playtest.voyage.slice(0,2).map(v=>v.destination),['逆潮峡','回声群岛']);
  const source = structuredClone(games[0]);
  const branch = await agent.runTool('weave_world',{...weave,voyage,sourceId:source.id,name:'新航路'},{},'branch');
  assert.equal(branch.game.meta.weaveOrigin.id,source.id);
  assert.deepEqual(games[0],source);
  assert.equal(branch.game.config.voyage.length,3);
  const output = await buildPlayableHtml(branch.game);
  assert.match(output.html,/"voyage":\[/);
  assert.doesNotMatch(output.html,/weaveOrigin/);
  const script = output.html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(()=>new Script(script));
});
