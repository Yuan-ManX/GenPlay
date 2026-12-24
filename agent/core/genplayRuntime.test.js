import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../index.js';

// Exercise GenPlay's request encoder, SSE decoder, validator and loop.
function mockModel(t, turns) {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push(JSON.parse(init.body));
    const turn = turns.shift();
    if (turn === undefined) return new Response('offline', { status: 503 });
    const calls = Array.isArray(turn);
    const delta = calls ? {
      tool_calls: turn.map(([name, args], index) => ({
        index, id: 'call_' + requests.length + '_' + index, type: 'function',
        function: { name, arguments: JSON.stringify(args) },
      })),
    } : { content: turn };
    const frames = [
      { role: 'assistant', ...delta }, {},
    ].map((part, i) => 'data: ' + JSON.stringify({
      id: 'mock', object: 'chat.completion.chunk', model: 'test',
      choices: [{ index: 0, delta: part, finish_reason: i ? (calls ? 'tool_calls' : 'stop') : null }],
    }) + '\n\n');
    return new Response(frames.join('') + 'data: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  });
  return requests;
}
const provider = { apiKey: 'test', model: 'test', baseURL: 'https://example.invalid/v1' };

test('GenPlay handles multiple sequential calls, focus, SSE, history and final reply', async t => {
  const requests = mockModel(t, [
    [['list_games', {}], ['describe_game', { game_id: 'g1' }]],
    '已查看。', [['describe_game', {}]], '继续。',
  ]);
  const game = { id: 'g1', genre: 'snake', name: 'test', config: {} };
  const agent = createAgent({ provider, gameService: { list: async () => [game], getById: async id => id === game.id ? game : null } });
  const events = [];
  const result = await agent.handleMessage({ sessionId: 'a', message: '查看游戏', onEvent: e => events.push(e) });
  assert.equal(result.reply, '已查看。');
  assert.equal(result.runtime, 'genplay-online');
  assert.equal(result.currentGameId, game.id);
  assert.ok(requests[0].tools.some(t => t.function.name === 'play_test'));
  assert.equal(requests[1].messages.filter(m => m.role === 'tool').length, 2);
  assert.deepEqual(events.filter(e => e.type === 'tool_end').map(e => e.ok), [true, true]);
  assert.equal(events.find(e => e.type === 'reply_token').chunk, result.reply);
  assert.equal(events.at(-1).type, 'done');
  const next = await agent.handleMessage({ sessionId: 'a', message: '再看一下' });
  assert.equal(next.toolResults[0].result.ok, true);
  assert.ok(requests[2].messages.some(m => m.content === '已查看。'));
});

test('GenPlay never replays mutations after provider failure', async t => {
  const requests = mockModel(t, [[['probe', {}]]]);
  let calls = 0;
  const agent = createAgent({ provider });
  agent.tools.register({ name: 'probe', description: 'test', parameters: { type: 'object', properties: {} },
    execute: async () => ({ ok: true, gameId: 'g' + ++calls, summary: '已保存' }) });
  const result = await agent.handleMessage({ sessionId: 'b', message: '创建游戏' });
  assert.equal(calls, 1);
  assert.equal(requests.length, 2);
  assert.match(result.reply, /已保存/);
  assert.equal(result.currentGameId, 'g1');
});

test('GenPlay enforces the tool budget inside one batch', async t => {
  mockModel(t, [[['list_games', {}], ['list_games', {}]]]);
  let calls = 0;
  const agent = createAgent({ provider, maxSteps: 1, gameService: { list: async () => { calls++; return []; } } });
  const result = await agent.handleMessage({ sessionId: 'c', message: 'list' });
  assert.equal(calls, 1);
  assert.match(result.reply, /上限/);
});

test('GenPlay cannot turn a release review into deletion or publication', async t => {
  mockModel(t, [[['delete_game', { gameId: 'g1', confirm: true }], ['publish_game', { gameId: 'g1' }]]]);
  let changes = 0;
  const agent = createAgent({ provider, gameService: {
    getById: async () => ({ id: 'g1', scripts: 'start' }),
    remove: async () => ++changes, publish: async () => ++changes,
  } });
  const r = await agent.handleMessage({ sessionId: 'review', message: '只做发布验收', selectedGameId: 'g1' });
  assert.equal(changes, 0);
  assert.deepEqual(r.toolTrace.map(t => t.ok), [false, false]);
});

test('GenPlay can remix, edit the copy and verify the actual engine in a single batch', async t => {
  mockModel(t, [[['remix_game', { sourceGameId: 'original' }],
    ['edit_config_field', { gameId: 'original', path: 'player.speed', value: 6 }],
    ['play_test', { duration: 2 }]], '已复刻并试玩。']);
  const original = { id: 'original', name: 'first', genre: 'shooter', config: { player: { speed: 2 } } };
  const games = new Map([[original.id, original]]);
  const save = game => { games.set(game.id, game); return game; };
  const agent = createAgent({ provider, gameService: {
    getById: async id => games.get(id),
    create: async data => save({ ...data, id: 'copy' }),
    update: async (id, data) => save({ ...games.get(id), ...data }),
  } });
  const result = await agent.handleMessage({ sessionId: 'remix', message: '复刻并改速度', selectedGameId: 'original' });
  assert.equal(result.currentGameId, 'copy');
  assert.equal(games.get('copy').config.player.speed, 6);
  assert.equal(original.config.player.speed, 2);
  assert.equal(result.playtest.frames, 120);
  assert.equal(result.toolTrace.length, 3);
});

test('same-session calls cannot interleave and aborted requests release the lock', async t => {
  mockModel(t, ['完成']);
  const agent = createAgent({ provider });
  const request = { sessionId: 'lock', message: 'hello' };
  const first = agent.handleMessage({ ...request, signal: AbortSignal.abort() });
  await assert.rejects(agent.handleMessage(request), /处理中/);
  await first;
  assert.equal(agent.activeSessions.size, 0);
});

test('release checklist only prepares an export, deletion needs confirmation', async () => {
  const { getPlaybook } = await import('./playbooks.js');
  const steps = getPlaybook('ship').steps.map(s => s.tool);
  assert.ok(steps.includes('play_test') && !steps.includes('publish_game'));
  let removes = 0;
  const agent = createAgent({ gameService: { remove: async () => ++removes } });
  const result = await agent.tools.invoke('delete_game', { gameId: 'g' });
  assert.equal(result.ok, false);
  assert.equal(removes, 0);
});

test('GenPlay compares a focused game and returns its first divergence without saving', async t => {
  const requests = mockModel(t, [[['compare_feel', {}]], '第 104 帧出现分差。']);
  const game = { id: 'g_trial', name: '星空远征', genre: 'shooter', config: {} };
  const agent = createAgent({ provider, gameService: { getById: async id => id === game.id ? game : null } });
  const result = await agent.handleMessage({ sessionId: 'trial', selectedGameId: game.id, message: '一局三变' });
  assert.deepEqual(result.toolTrace, [{ tool: 'compare_feel', ok: true }]);
  assert.equal(result.editorActions[0].type, 'studio:trial');
  assert.match(requests[1].messages.find(m => m.role === 'tool').content, /104 帧/);
});

test('GenPlay accepts a custom route and event rules and checks the new draft', async t => {
  const args = { name:'渡口', route:[[15,50],[38,60],[60,20]], rules:[{when:'beat',then:'clear'}] };
  const requests = mockModel(t, [[['weave_world', args]], '新航路已就绪。']);
  let game;
  const agent = createAgent({provider,gameService:{
    create:async g=>game={...g,id:'g_score'}, getById:async id=>id===game?.id ? game : null,
  }});
  const result = await agent.handleMessage({sessionId:'weave',message:'创建织境，三个星点，每四拍清空暗星'});
  assert.ok(requests[0].tools.some(t=>t.function.name==='weave_world'));
  assert.deepEqual(result.toolTrace,[{tool:'weave_world',ok:true},{tool:'play_test',ok:true}]);
  assert.equal(result.currentGameId,game.id);
  assert.deepEqual(game.config.weave.route,args.route);
  assert.deepEqual(game.config.weave.rules,args.rules);
});

test('GenPlay keeps nested Weave chapters and reports their individual sailing checks', async t => {
  const voyage = [
    { parent:0, gate:'signal', title:'鲸落', line:'听海。', spec:{ voice:'bass', tempo:90 } },
    { parent:1, gate:'win', title:'白昼', spec:{ goal:'open', sky:'iris' } },
  ];
  mockModel(t, [[['weave_world', { name:'潮声', voyage }]], '已完成航路图。']);
  let game;
  const agent = createAgent({provider,gameService:{
    create:async g=>game={...g,id:'g_tide'}, getById:async id=>id===game?.id ? game : null,
  }});
  const result = await agent.handleMessage({sessionId:'tide',message:'创建多章节织境《潮声》'});
  assert.equal(result.runtime,'genplay-online');
  assert.equal(game.config.voyage[1].parent,1);
  assert.equal(game.config.voyage[0].spec.voice,'bass');
  assert.deepEqual(result.playtest.voyage.map(v=>v.title),['出发港','出发港','鲸落','白昼']);
});

function shooterFixture(online = false) {
  const games = new Map(['one','two'].map(id => [id,{id,genre:'shooter',name:id,
    config:{player:{speed:3}, enemy:{speed:2}}}]));
  const gameService = {
    getById:async id=>games.get(id),
    update:async(id,data)=>{
      const g={...games.get(id),...data};
      games.set(id,g);
      return g;
    },
  };
  const agent=createAgent({provider,gameService});
  if (!online) agent.provider.apiKey = '';
  const send = message => agent.handleMessage({sessionId:'probe',message,selectedGameId:'one'});
  return {agent,games,send};
}

test('GenPlay sees the last edit and test comparison before writing a reply',async t=>{
  const requests=mockModel(t,[[['edit_config_field',{path:'player.speed',value:6}],
    ['edit_config_field',{path:'player.speed',value:8}]],'已检查。']);
  const {send}=shooterFixture(true);
  const result=await send('把玩家速度改到 8');
  assert.deepEqual(result.toolTrace.map(t=>t.tool),['edit_config_field','edit_config_field','play_test']);
  const last=requests[1].messages.filter(m=>m.role==='tool').at(-1);
  const observation=JSON.parse(last.content);
  assert.deepEqual(observation.verification,result.checks[0]);
  assert.equal(observation.verification.before.firstScoreFrame,103);
  assert.equal(observation.verification.after.firstScoreFrame,null);
  assert.equal(observation.verification.seed,42);
});

test('GenPlay rechecks later changes and keeps checks scoped to their work',async t=>{
  mockModel(t,[[['edit_config_field',{path:'player.speed',value:5}],
    ['play_test',{gameId:'one',duration:2,seed:5}],
    ['edit_config_field',{gameId:'two',path:'player.speed',value:8}]],
    [['edit_config_field',{gameId:'one',path:'player.speed',value:8}]],'完成。']);
  const {send}=shooterFixture(true);
  const result=await send('调整两款游戏');
  assert.deepEqual(result.checks.map(c=>c.id).sort(),['one','two']);
  assert.equal(result.currentGameId,'one');
  assert.equal(result.toolTrace.filter(t=>t.tool==='play_test').length,3);
  assert.equal(result.checks.find(c=>c.id==='one').before.firstScoreFrame,103);
});

test('explicit check satisfies the current edit without changing the test seed',async t=>{
  mockModel(t,[[['edit_config_field',{path:'player.speed',value:5}],
    ['play_test',{duration:2,seed:5}]],'完成。']);
  const {send}=shooterFixture(true);
  const result=await send('试跑两秒');
  assert.equal(result.toolTrace.length,2);
  assert.equal(result.checks[0].seed,5);
  assert.equal(result.checks[0].duration,2);
  assert.equal(result.checks[0].before.frames,120);
});

test('local plan, read-only field, independent actor speeds and multi-step redo',async t=>{
  t.mock.method(globalThis,'fetch',()=>assert.fail('local planning must not call a provider'));
  const {send,games,agent}=shooterFixture();
  const field=await send('读取 config.player.speed');
  assert.equal(field.runtime,'genplay-local');
  assert.deepEqual(field.toolTrace,[{tool:'edit_config_field',ok:true}]);
  assert.deepEqual(field.checks,[]);
  assert.equal(agent.undoManager.peek('one').pastCount,0);
  for (const [message,p,e] of [['把 player.speed 改成 8',8,2],['把敌人速度改成 6',8,6],
    ['撤销',8,2],['撤销',3,2],['重做',8,2],['重做',8,6]]) {
    const result=await send(message);
    assert.equal(result.checks.length,1,message);
    assert.equal(games.get('one').config.player.speed,p);
    assert.equal(games.get('one').config.enemy.speed,e);
  }
  const run=await send('自动试玩 2 秒，种子 75');
  assert.deepEqual(run.toolTrace,[{tool:'play_test',ok:true}]);
  assert.equal(run.playtest.seed,75);
});

test('failed undo and redo writes preserve the snapshot for a retry',async()=>{
  const {send,games,agent}=shooterFixture();
  await send('把玩家速度改成 8');
  const update=agent.gameService.update;
  for (const [message,expected] of [['撤销',3],['重做',8]]) {
    const before=games.get('one');
    const stack=agent.undoManager.peek('one');
    agent.gameService.update=async()=>{ throw new Error('write failed'); };
    const failed=await send(message);
    assert.deepEqual(failed.toolTrace,[{tool:'undo_redo',ok:false}]);
    assert.deepEqual(failed.checks,[]);
    assert.equal(games.get('one'),before);
    assert.deepEqual(agent.undoManager.peek('one'),stack);
    agent.gameService.update=update;
    const retried=await send(message);
    assert.equal(retried.checks.length,1);
    assert.equal(games.get('one').config.player.speed,expected);
  }
});

test('editor-only level drafts never report a playtest of the saved game',async t=>{
  mockModel(t,[[['procedural_level',{levelType:'maze',seed:123}]],'已生成草稿。']);
  const {send}=shooterFixture(true);
  const result=await send('生成迷宫草稿');
  assert.deepEqual(result.toolTrace,[{tool:'procedural_level',ok:true}]);
  assert.deepEqual(result.checks,[]);
  assert.equal(result.editorActions[0].type,'studio:patch-config');
});

test('GenPlay validates editor arguments and repairs field aliases',async()=>{
  const {agent,games}=shooterFixture();
  const run=(args)=>agent.runEditorTool('edit_config_field',args,'e');
  assert.equal((await run({game_id:'one',value:99})).ok,false);
  assert.equal((await run({game_id:'one',path:'player.speed',value:8})).ok,true);
  assert.equal(games.get('one').config.player.speed,8);
});

test('long observations remain valid JSON and do not lose the game ID',async t=>{
  const requests=mockModel(t,[[['describe_game',{gameId:'one'}]],'查看完毕']);
  const {send,games}=shooterFixture(true);
  games.get('one').config.large='a'.repeat(15000);
  await send('查看游戏');
  const observation=JSON.parse(requests[1].messages.find(m=>m.role==='tool').content);
  assert.equal(observation.gameId,'one');
  assert.ok(observation.truncated);
});

test('GenPlay receives a recorded summary, never the player tape, and cannot forge it',async t=>{
  const requests = mockModel(t,[[['compare_feel',{mode:'recap'}]],'已回顾。',
    [['compare_feel',{mode:'recap',recording:{tape:[1,2,4,8],updatedAt:'v1'}}]],'再次回顾。']);
  const {agent,send,games} = shooterFixture(true);
  games.get('one').updatedAt = 'v1';
  const tape = Array(140).fill(17);
  const recorded = await agent.runEditorTool('compare_feel',{gameId:'one', recording:{tape,updatedAt:'v1'}},'probe');
  assert.equal(recorded.ok,true);
  assert.equal(requests.length,0);
  for (let i=0; i<2; i++) {
    const result = await send('回顾实玩');
    assert.equal(result.toolResults[0].result.summary,recorded.summary);
    assert.deepEqual(result.editorActions,[]);
  }
  assert.match(requests[1].messages.at(-1).content,/实玩进化/);
  assert.ok(!JSON.stringify(requests).includes(JSON.stringify(tape)));
  assert.ok(!JSON.stringify(agent.memory.get('probe')).includes(JSON.stringify(tape)));
});

test('GenPlay loads a compact catalog, expands once and resets on a new message', async t => {
  const requests = mockModel(t, [
    [['load_tool_catalog',{}]], [['list_games',{}]], '已查看。', '继续。',
  ]);
  const agent = createAgent({provider,gameService:{list:async()=>[]}});
  const events = [];
  const send = message => agent.handleMessage({sessionId:'catalog',message,onEvent:e=>events.push(e)});
  const result = await send('查看作品');
  await send('继续');
  const names = index => requests[index].tools.map(t=>t.function.name);
  assert.ok(names(0).includes('load_tool_catalog'));
  assert.ok(!names(0).includes('compose_music'));
  assert.deepEqual(names(1),agent.tools.listNames());
  assert.deepEqual(names(2),names(1));
  assert.deepEqual(names(3),names(0));
  assert.deepEqual(result.toolTrace,[{tool:'list_games',ok:true}]);
  assert.deepEqual(events.filter(e=>e.type==='plan').map(e=>e.tools),[['list_games']]);
  assert.equal(requests[1].messages.at(-1).tool_call_id,'call_1_0');
});

test('GenPlay routes multilingual briefs to creative tools and combines disciplines', async t => {
  const briefs = ['add music','添加配乐','音楽を作る','음악 만들기','añade música','创作角色对话、背景画面和音乐'];
  const requests = mockModel(t,briefs.map(()=>'OK'));
  const {send} = shooterFixture(true);
  for (const brief of briefs) await send(brief);
  for (const request of requests) assert.ok(request.tools.some(t=>t.function.name==='compose_music'));
  const combined = requests.at(-1).tools.map(t=>t.function.name);
  assert.ok(combined.includes('generate_dialogue_tree'));
  assert.ok(combined.includes('generate_asset'));
});

test('GenPlay reuses requested playtest conditions for that work only, with a fresh baseline',async t=>{
  const requests=mockModel(t,[
    [['play_test',{duration:2,seed:75}]],'已试玩。',
    [['edit_config_field',{path:'player.speed',value:7}]],'已检查。',
    [['edit_config_field',{path:'player.speed',value:6}]],'已检查。',
  ]);
  const {agent,send,games}=shooterFixture(true);
  const trial=await send('自动试玩 2 秒，种子 75');
  assert.equal(trial.playtest.seed,75);
  games.get('one').config.player.speed=8;
  const edit=await send('把玩家速度调到 7');
  assert.equal(edit.checks[0].duration,2);
  assert.equal(edit.checks[0].seed,75);
  assert.equal(edit.checks[0].before.frames,120);
  assert.match(requests[2].messages[0].content,/"seed":75/);
  const other=await agent.handleMessage({sessionId:'probe',message:'调速',selectedGameId:'two'});
  assert.equal(other.checks[0].duration,3);
  assert.equal(other.checks[0].seed,42);
  assert.doesNotMatch(requests[4].messages[0].content,/Last requested playtest/);
});

test('GenPlay interrupts a dependent batch when a new game cannot be created',async t=>{
  const requests=mockModel(t,[[['remix_game',{sourceGameId:'missing'}],
    ['edit_config_field',{path:'player.speed',value:8}]]]);
  const {send,games}=shooterFixture(true);
  const result=await send('复刻并调整速度');
  assert.equal(requests.length,1);
  assert.deepEqual(result.toolTrace,[{tool:'remix_game',ok:false}]);
  assert.equal(games.get('one').config.player.speed,3);
  assert.match(result.reply,/未能创建新作品/);
});

test('GenPlay streams the opening words before the model finishes', {timeout:3000}, async t=>{
  const enc = new TextEncoder();
  let controller;
  const body = new ReadableStream({start(c){controller=c;}});
  const send = (content,finish_reason=null) => controller.enqueue(enc.encode('data: ' +
    JSON.stringify({choices:[{index:0,delta:{content},finish_reason}]}) + '\n\n'));
  t.mock.method(globalThis,'fetch',async()=>new Response(body,{headers:{'Content-Type':'text/event-stream'}}));
  const agent=createAgent({provider});
  const chunks=[];
  send('雨落');
  const result=await agent.handleMessage({sessionId:'stream',message:'给作品起名',onEvent:event=>{
    if (event.type!=='reply_token') return;
    chunks.push(event.chunk);
    if (chunks.length===1) {
      send('星港','stop');
      controller.enqueue(enc.encode('data: [DONE]\n\n'));
      controller.close();
    }
  }});
  assert.deepEqual(chunks,['雨落','星港']);
  assert.equal(result.reply,'雨落星港');
});

test('GenPlay local edits keep the previous chat experiment, including a zero seed',async()=>{
  const {send} = shooterFixture();
  const trial = await send('自动试玩 2 秒，种子 0');
  assert.equal(trial.playtest.seed,0);
  const next = await send('把玩家速度改成 6');
  assert.equal(next.checks[0].seed,0);
  assert.equal(next.checks[0].before.frames,120);
});

test('GenPlay returns field feedback and accepts the corrected call on the next step',async t=>{
  const requests=mockModel(t,[
    [['play_test',{duration:60}]],
    [['play_test',{duration:2}]],'检查完成。',
  ]);
  const {send}=shooterFixture(true);
  const result=await send('检查当前关卡');
  assert.deepEqual(result.toolTrace.map(step=>step.ok),[false,true]);
  assert.match(JSON.parse(requests[1].messages.at(-1).content).error,/duration/);
  assert.equal(result.playtest.frames,120);
});

test('localized titles keep spaces and do not change the selected game genre', () => {
  const {planner} = createAgent({});
  const args = planner.extractArgs('create_game','创建一个太空射击游戏，名叫「Star Breakout」，穿过陨石带');
  assert.equal(args.name,'Star Breakout');
  assert.equal(args.genre,'shooter');
});

test('design session corrects an incompatible mechanic and waits for review before running',async t=>{
  const race = {name:'Overtake',genre:'racing',description:'Dodge the barriers'};
  const requests = mockModel(t,[
    [['propose_design',{create_game:race,tweak_params:{enemyHp:10}}]],
    [['propose_design',{create_game:race,apply_style_theme:{theme:'sunset'},compose_music:{mood:'intense'}}]],
  ]);
  let game;
  const agent = createAgent({provider,gameService:{
    create:async data=>(game={...data,id:'race',updatedAt:'v1'}),
    update:async (id,data)=>(game={...game,...data}),
    getById:async id=>game?.id===id ? game : null,
  }});
  const send=message=>agent.handleMessage({sessionId:'design',message});
  const draft=await send('Plan first: Create a sunset racing game with intense music');
  assert.equal(requests.length,2);
  assert.deepEqual(requests[0].tools.map(t=>t.function.name),['propose_design']);
  assert.match(requests[1].messages.at(-1).content,/enemyHp/);
  assert.equal(draft.runtime,'genplay-online');
  assert.equal(game,undefined);
  assert.deepEqual(draft.toolTrace,[]);
  assert.deepEqual(draft.creationPlan.steps.map(s=>s.action.name),
    ['create_game','apply_style_theme','compose_music','play_test']);
  agent.provider.apiKey='';
  const done=await send('Run plan');
  assert.equal(done.creationPlan.status,'completed');
  assert.equal(game.name,race.name);
  assert.ok(game.audio.composed);
  assert.equal(done.checks[0].after.frames>0,true);
  assert.equal(requests.length,2);
});

test('a model outage falls back to a reviewable local draft',async t=>{
  mockModel(t,[]);
  const agent = createAgent({provider});
  const draft=await agent.handleMessage({sessionId:'offline',message:'Plan first: Create a shooter'});
  assert.match(draft.reply,/本地预览/);
  assert.equal(draft.runtime,'genplay-local');
  assert.deepEqual(draft.creationPlan.steps.map(s=>s.action.name),['create_game','play_test']);
  assert.deepEqual(draft.toolTrace,[]);
});

test('the online agent sees separate fixed-input and two-run results before answering',async t=>{
  const world={name:'Ember',melody:'C4 E4 G4 C5',rules:[
    {when:'dash',then:'score',remember:'ember'},
    {when:'light',after:'dash',then:'clear',requires:'ember',motion:'burst',sky:'dusk'},
  ]};
  const requests=mockModel(t,[[['weave_world',world]],'The second run unlocked Ember.']);
  let game;
  const agent=createAgent({provider,gameService:{
    create:async g=>game={...g,id:'return'},getById:async()=>game,
  }});
  const result=await agent.handleMessage({sessionId:'return',message:'Create a Weave world that remembers the dash.'});
  const data=JSON.parse(requests[1].messages.find(m=>m.role==='tool').content);
  assert.deepEqual(data.verification.returnTrial,result.checks[0].returnTrial);
  assert.deepEqual(data.verification.returnTrial.map(r=>r.unlocked),[[],['ember']]);
  assert.equal(data.verification.ruleHits[1].hits,0);
});

test('an online design preserves the requested mechanics through a short model description',async t=>{
  const requests=mockModel(t,[[['propose_design',{create_game:{genre:'adventure',description:'A quick treasure hunt'}}]]]);
  let game;
  const agent=createAgent({provider,gameService:{
    create:async data=>(game={...data,id:'treasure',updatedAt:'v1'}),
    getById:async id=>game?.id===id ? game : null,
  }});
  const send=message=>agent.handleMessage({sessionId:'hunt',message});
  const draft=await send('Plan first create an adventure game, dash then crystal within 2 seconds for a shield, on return bonus');
  const rule=draft.creationPlan.steps[0].action.params.resonance;
  assert.equal(rule.span,2);
  assert.equal(rule.returnGift,'bonus');
  assert.equal(game,undefined);
  const done=await send('Run plan');
  assert.equal(done.creationPlan.status,'completed');
  assert.deepEqual(game.config.resonance,rule);
  assert.equal(requests.length,1);
});

test('a live direction skips old batch edits, preserves completed work and steers the next model call',async t=>{
  const requests=mockModel(t,[
    [['create_game',{genre:'adventure',description:'Dash then crystal for a shield'}],['tweak_params',{hp:1}]],
    [['tweak_params',{hp:6}]], 'Adjusted.',
  ]);
  let game,turnId;
  const writes=[];
  const agent=createAgent({provider,gameService:{
    create:async data=>(game={...data,id:'cave',updatedAt:'v1'}),
    getById:async()=>game,
    update:async (_,data)=>{ writes.push(data.config.player.hp);return game={...game,...data,updatedAt:'v2'}; },
  }});
  const events=[];
  const result=await agent.handleMessage({sessionId:'live',message:'Create an adventure game',onEvent:event=>{
    events.push(event);
    if (event.type==='direction_open') turnId=event.turnId;
    if (event.type==='tool_end' && event.tool==='create_game') {
      assert.ok(agent.directions.submit({sessionId:'live',turnId,message:'Give me 6 HP and suggest a theme'}));
    }
  }});
  assert.deepEqual(writes,[6]);
  assert.equal(result.reply.startsWith('Adjusted.'),true);
  assert.equal(result.currentGameId,'cave');
  assert.deepEqual(result.directions,['Give me 6 HP and suggest a theme']);
  assert.equal(events.find(e=>e.type==='direction_read').skipped,1);
  const next=requests[1].messages;
  assert.equal(next.at(-1).content,result.directions[0]);
  assert.equal(next.filter(m=>m.role==='tool').length,2);
  assert.match(next[0].content,/Current studio state.*cave/);
  assert.match(next.at(-2).content,/Skipped/);
  assert.ok(JSON.parse(next.at(-3).content).verification);
  assert.ok(requests[1].tools.some(t=>t.function.name==='apply_style_theme'));
  assert.equal(agent.memory.get('live').at(-2).content,result.directions[0]);
});

test('steering supersedes obsolete model text and actions before a new batch begins',async t=>{
  const requests=mockModel(t,[
    [['list_games',{}]],'Stale answer','Revised.',
  ]);
  let turnId,calls=0;
  const agent=createAgent({provider,gameService:{list:async()=>{calls++;return [];}}});
  const result=await agent.handleMessage({sessionId:'supersede',message:'List',onEvent:event=>{
    if (event.type==='direction_open') turnId=event.turnId;
    if (event.type==='plan') agent.directions.submit({sessionId:'supersede',turnId,message:'Just explain instead'});
    if (event.type==='reply_token' && event.chunk==='Stale answer') agent.directions.submit({sessionId:'supersede',turnId,message:'Keep it short'});
  }});
  assert.equal(calls,0);
  assert.equal(result.reply,'Revised.');
  assert.equal(requests[2].messages.at(-1).content,'Keep it short');
  assert.ok(!requests[2].messages.some(m=>m.content==='Stale answer'));
  assert.deepEqual(result.toolTrace,[]);
});

test('a new session sees the focused game mechanics without needing earlier chat',async t=>{
  const requests=mockModel(t,['Ready']);
  const game={id:'reef',genre:'adventure',theme:{name:'深海秘境'},config:{resonance:{
    chain:['dash','crystal'],span:3,gift:'guard',returnGift:'bonus',color:'ice',motion:'star',cue:'silent',
  }}};
  const agent=createAgent({provider,gameService:{getById:async()=>game}});
  await agent.handleMessage({sessionId:'fresh',selectedGameId:game.id,message:'What changes when I return?'});
  const context=requests[0].messages[0].content;
  assert.match(context,/chain=dash>crystal@3s/);
  assert.match(context,/returnGift=bonus/);
  assert.match(context,/theme=深海秘境/);
});

test('an extended creation keeps tool pairs and latest observations when older detail is condensed',async t=>{
  const requests=mockModel(t,[
    [['inspect_level',{}]],[['inspect_level',{}]],[['inspect_level',{}]],'Ready',
  ]);
  let index=0;
  const agent=createAgent({provider});
  agent.tools.register({name:'inspect_level',description:'Show a generated level',
    parameters:{type:'object',properties:{}},
    execute:async()=>({ok:true,description:'x'.repeat(4850),summary:'Level '+(++index)})});
  await agent.handleMessage({sessionId:'long',message:'Inspect three levels'});
  const last=requests.at(-1).messages;
  const results=last.filter(m=>m.role==='tool');
  assert.deepEqual(results.map(m=>m.tool_call_id),last.flatMap(m=>m.tool_calls?.map(c=>c.id)||[]));
  assert.equal(JSON.parse(results[0].content).condensed,true);
  assert.equal(JSON.parse(results.at(-1).content).description.length,4850);
  assert.equal(JSON.parse(requests[1].messages.at(-1).content).description.length,4850);
});
