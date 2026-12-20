import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../index.js';
import { getTemplate } from '../templates/gameTemplates.js';
import { echoVoyage } from './echoVoyage.js';
import { weaveChapters, weaveDestination, weaveNote } from '../../web/src/gameplay/weave.js';

const run = (mask,frames=240) => Array(frames).fill(mask);
const fixture = () => {
  const source = {id:'g_123456',name:'潮声',genre:'shooter',updatedAt:'v1',config:getTemplate('shooter').config};
  const saved = [];
  const agent = createAgent({provider:{apiKey:''},gameService:{
    getById:async id=>id === source.id ? source : null,
    create:async game=>{ saved.push(game); return {...game,id:'g_draft'}; },
  }});
  const record = (tape,previous=[]) => agent.runEditorTool('compare_feel',{
    gameId:source.id,seed:42,recording:{updatedAt:source.updatedAt,tape,previous},
  },'studio');
  const send = (message='回声航路',sessionId='studio') => agent.handleMessage({message,sessionId,selectedGameId:source.id});
  return {source,saved,agent,record,send};
};

test('turning a run into a score changes exactly the note containing the tested move',async()=>{
  const {record} = fixture();
  const report = await record(run(16));
  const {config,tracks,checks} = report.echo;
  const chapters = weaveChapters(config);
  assert.equal(chapters.length,2);
  const anchor = Math.floor((report.advice.move.frame-1)*config.weave.route.length/240);
  assert.equal(tracks[1].note,anchor);
  const notes = chapters.map(c=>c.spec.route.map(([,y])=>weaveNote(y)));
  for (const chapter of chapters) {
    for (const [x,y] of chapter.spec.route) assert.ok(Math.hypot((x-50)*6.4,(y-28)*4) >= 50);
  }
  assert.deepEqual(notes[0].flatMap((n,i)=>n!==notes[1][i]?[i]:[]),[anchor]);
  assert.equal(chapters[1].gate,'signal');
  assert.deepEqual(checks.map(c=>c.destination),['出发港','一招之差','出发港']);
  assert.ok(checks.every(c=>c.reached));
});

test('three recordings connect in order and only a measured move creates a beacon',async()=>{
  const {record} = fixture();
  const {echo,advice} = await record(run(16),[{seed:40,tape:run(1,140)},{seed:41,tape:run(8,200)}]);
  const chapters = weaveChapters(echo.config);
  assert.equal(chapters.length,4);
  assert.equal(weaveDestination(chapters,0,true,false),1);
  assert.equal(weaveDestination(chapters,1,true,false),2);
  assert.equal(weaveDestination(chapters,2,true,false),0);
  assert.equal(weaveDestination(chapters,advice.move.index,true,true),3);
  assert.equal(echo.checks.length,5);
  assert.ok(echo.checks.every(c=>c.reached));
  const simple = await record(run(1,60));
  assert.equal(simple.advice.move,null);
  assert.deepEqual(simple.echo.config.voyage,[]);
  assert.equal(simple.echo.checks.length,1);
});

test('a direct path that touches the beacon is retuned and both exits are checked again',()=>{
  const report = {rounds:[{results:[{status:'进行中',score:0}]}],advice:{move:{index:0,frame:120}}};
  const score = echoVoyage('shooter',[{tape:run(10)}],report);
  assert.equal(score.retuned,true);
  assert.ok(score.checks.every(c=>c.reached));
  assert.notEqual(score.checks[0].destination,score.checks[1].destination);
  assert.deepEqual(score,echoVoyage('shooter',[{tape:run(10)}],report));
});

test('all held shooter inputs keep the companion clear and both exits reachable across recording lengths',()=>{
  for (let frames=60; frames<=600; frames+=15) {
    for (let mask=1; mask<32; mask++) {
      // Exercise the score compiler with a synthetic transition, independent of coaching.
      const move = { index:0, frame:1 + mask*37 % frames, action:mask%2 ? 'left' : 'right' };
      const report = {rounds:[{results:[{status:'进行中',score:0}]}],advice:{move}};
      const {config,checks} = echoVoyage('shooter',[{tape:run(mask,frames)}],report);
      const label = 'mask ' + mask + ', frames ' + frames;
      assert.ok(checks.every(c=>c.reached),label);
      for (const {route} of [config.weave,config.voyage[0].spec]) {
        for (const [x,y] of route) assert.ok(Math.hypot((x-50)*6.4,(y-28)*4) >= 50,label);
      }
      const alt = config.voyage[0].spec.route;
      assert.equal(alt.filter(([,y],i) => weaveNote(y) !== weaveNote(config.weave.route[i][1])).length,1,label);
    }
  }
});

test('chat retrieves only a local derived score for the correct game version and session',async t=>{
  const {source,agent,record,send,saved} = fixture();
  agent.provider.apiKey = 'test';
  const network = t.mock.method(globalThis,'fetch',async()=>{throw new Error('unexpected network');});
  const tape = run(16);
  const {echo} = await record(tape);
  const reply = await send('把这局织成航路');
  assert.deepEqual(reply.editorActions[0].payload.echo,echo);
  assert.equal(reply.runtime,'genplay-local');
  assert.ok(!JSON.stringify(reply).includes(JSON.stringify(tape)));
  assert.ok(!JSON.stringify(echo).includes('tape'));
  assert.equal(saved.length,0);
  reply.editorActions[0].payload.echo.config.weave.tempo = 0;
  assert.deepEqual((await send('试演回声航路')).editorActions[0].payload.echo,echo);
  assert.equal((await send('回声航路','other')).editorActions.length,0);
  source.updatedAt = 'v2';
  assert.equal((await send()).editorActions.length,0);
  await record(run(16,59));
  assert.match((await send()).reply,/至少录满 1 秒/);
  await record(tape);
  agent.reset('studio');
  assert.equal((await send()).editorActions.length,0);
  assert.equal(network.mock.callCount(),0);
});

test('only explicit saving writes the previewed score as a separate draft and stale saves fail',async()=>{
  const {record,agent,source,saved} = fixture();
  const before = structuredClone(source);
  const {echo} = await record(run(16));
  const save = ()=>agent.runEditorTool('weave_world',{sourceId:source.id,sourceVersion:'v1',brief:echo.brief,
    ...echo.config.weave,voyage:echo.config.voyage,name:'航路'},'studio');
  assert.equal((await save()).ok,true);
  assert.equal(saved[0].status,'draft');
  assert.deepEqual(saved[0].config,echo.config);
  assert.deepEqual(saved[0].meta.weaveOrigin,{id:source.id,name:source.name});
  assert.deepEqual(source,before);
  source.updatedAt='v2';
  assert.equal((await save()).ok,false);
  assert.equal(saved.length,1);
});
