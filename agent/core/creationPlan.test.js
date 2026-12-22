import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {MemoryStore} from './memory.js';
import {getTemplate} from '../templates/gameTemplates.js';
import {AgentService} from '../../backend/services/AgentService.js';

function studio(t, persist=false) {
  const games = new Map();
  const writes = [];
  let rev = 0;
  const save = (id,data) => {
    const g = {...games.get(id),...data,id,updatedAt:'v'+(++rev)};
    games.set(id,g);
    return g;
  };
  for (const id of ['one','two']) save(id,{name:id,genre:'shooter',config:structuredClone(getTemplate('shooter').config)});
  const db = {
    getById:async id=>games.get(id),
    create:async data=>{ writes.push('create'); return save('game_'+games.size,data); },
    update:async (id,data)=>{ writes.push(id); return save(id,data); },
  };
  const dir = persist && mkdtempSync(join(tmpdir(),'gp-plan-'));
  if (dir) t.after(()=>rmSync(dir,{recursive:true,force:true}));
  function restart(){
    const memory = new MemoryStore(40,30,{persistPath:dir && join(dir,'memory.json')});
    t.after(()=>clearTimeout(memory._saveTimer));
    const service = new AgentService(db,{memory});
    service.agent.provider.apiKey = '';
    const send = (message,extra={})=>service.chatStream({sessionId:'s',message,...extra});
    return {service,send,agent:service.agent,db,games,writes,restart};
  }
  return restart();
}
const preview = '只规划先创建一个叫星河的射击游戏，然后把玩家速度调到 6，再把敌人速度调到 2，最后自动试玩 5 秒，种子 75';
const target = {selectedGameId:'one'};

test('preview, edit, stale button, single step and restart keep a single work', async t=>{
  const {send,writes,restart,games} = studio(t,true);
  const start = await send(preview);
  assert.equal(start.creationPlan.steps.length,4);
  const edited = await send('把第 3 步改为把玩家速度改为 7，敌人速度改为 2',{planId:start.creationPlan.revision});
  assert.match((await send('执行计划',{planId:start.creationPlan.revision})).reply,/失效/);
  assert.deepEqual(writes,[]);
  const first = await send('执行下一步',{planId:edited.creationPlan.revision});
  assert.equal(first.creationPlan.status,'paused');
  assert.deepEqual(writes,['create']);
  const {send:resume,service} = restart();
  assert.match(service.listSessions()[0].planProgress,/1\/4/);
  assert.equal(service.getSession('s').currentGameId,'game_2');
  const events = [];
  const final = await resume('继续计划',{onEvent:e=>events.push(e)});
  assert.equal(final.creationPlan.status,'completed');
  assert.deepEqual(events.filter(e=>e.type==='creation_plan').map(e=>e.plan.status),['running','running','running','completed']);
  assert.equal(final.checks[0].after.frames,300);
  assert.equal(final.checks[0].seed,75);
  assert.ok(final.checks[0].before);
  assert.equal(games.get('game_2').config.player.speed,7);
  assert.equal(games.get('game_2').config.enemy.speed,2);
  await resume('继续计划');
  assert.deepEqual(writes,['create','game_2','game_2']);
});

test('focus, external edits, explicit version refresh and cancellation', async t=>{
  const {send,db,writes,service} = studio(t);
  await send('创作计划：把玩家速度调到 6，然后把敌人速度调到 2 game#two',target);
  assert.match((await send('执行计划',target)).reply,/切回/);
  await db.update('two',{name:'外部修改'});
  const here = {selectedGameId:'two'};
  assert.equal((await send('继续计划',here)).creationPlan.status,'stale');
  assert.equal((await send('更新计划版本',here)).creationPlan.status,'ready');
  assert.deepEqual(writes,['two']);
  await send('执行下一步',here);
  await send('取消计划');
  assert.equal((await send('继续计划')).creationPlan.status,'cancelled');
  assert.deepEqual(writes,['two','two']);
  service.reset('s');
  assert.equal(service.getSession('s'),null);
  assert.equal((await send('继续计划')).creationPlan,undefined);
});

test('invalid batch and irreversible actions never run from the plan', async t=>{
  const {send,writes} = studio(t);
  for(const step of ['发布游戏','删除游戏','创建另一个射击游戏','不要修改玩家速度']){
    const r = await send('先规划：把玩家速度调到 6，然后'+step,target);
    assert.equal(r.creationPlan.steps[1].status,'blocked');
    await send('执行计划');
    await send('取消计划');
  }
  assert.deepEqual(writes,[]);
});

test('interrupted step with unknown outcome is never repeated on recovery', async t=>{
  const {service,restart,writes} = studio(t,true);
  service.memory.setPlan('s',{id:'test',revision:'r1',gameId:'two',status:'running',
    steps:[{text:'创建射击游戏',status:'running'}]},true);
  const recovered = restart();
  assert.equal(recovered.service.getSession('s').messages.at(-1).meta.creationPlan.revision,'r1');
  assert.match((await recovered.send('继续计划')).reply,/核对/);
  assert.match((await recovered.send('把第 1 步改为创建射击游戏')).reply,/核对/);
  assert.deepEqual(writes,[]);
});

test('stop after an edit, retry a failed step and preserve ordering without replay', async t=>{
  const {send,writes,db,games} = studio(t);
  const ctrl = new AbortController();
  const stopped = await send('把玩家速度调到 7，然后把敌人速度调到 2，最后自动试玩 3 秒',{
    ...target,signal:ctrl.signal,onEvent:e=>{if(e.type==='tool_end')ctrl.abort();},
  });
  assert.deepEqual(stopped.creationPlan.steps.map(s=>s.status),['done','pending','pending']);
  const update = db.update;
  db.update = async ()=>{throw new Error('暂不可写');};
  const failed = await send('继续计划');
  assert.deepEqual(failed.creationPlan.steps.map(s=>s.status),['done','failed','pending']);
  db.update = update;
  assert.equal((await send('继续计划')).creationPlan.status,'completed');
  assert.deepEqual(writes,['one','one']);
  assert.equal(games.get('one').config.player.speed,7);
});

test('per-turn budget, actor-specific multiplier and measured game run', async t=>{
  const {agent,send,games} = studio(t);
  const {speed} = games.get('one').config.player;
  const base = games.get('one').config.enemy.speed;
  agent.maxSteps=1;
  const a = await send('敌人速度加倍，然后运行游戏',target);
  assert.equal(a.creationPlan.status,'paused');
  assert.equal(games.get('one').config.enemy.speed,base*2);
  assert.equal(games.get('one').config.player.speed,speed);
  const b = await send('继续计划');
  assert.equal(b.creationPlan.status,'completed');
  assert.deepEqual(b.toolTrace,[{tool:'run_game',ok:true}]);
  const {runCount,lastRun} = games.get('one');
  assert.equal(runCount,1);
  assert.equal(lastRun.frames,180);
  assert.equal(lastRun.seed,42);
  assert.ok(lastRun.durationMs>0);
});

test('review reads persisted actions locally and repeating it does not replace them', async t=>{
  const {send,restart} = studio(t,true);
  await send('把玩家速度调到 7，然后运行游戏',target);
  const restored = restart();
  restored.agent.provider.apiKey = 'test';
  t.mock.method(globalThis,'fetch',async ()=>{throw new Error('unexpected network');});
  const a = await restored.send('回顾上次创作');
  const b = await restored.send('回顾上次创作');
  assert.equal(globalThis.fetch.mock.callCount(),0);
  assert.equal(a.reply,b.reply);
  assert.match(a.reply,/2\/2/);
  assert.match(a.reply,/180 帧/);
  assert.doesNotMatch(a.reply,/tweak_params|run_game|gameId/);
  assert.equal(a.toolResults[0].result.trace.steps.length,2);
});

test('overlapping writes to one work are rejected and release on completion', async t=>{
  const {db,agent,writes} = studio(t);
  const ready = Promise.withResolvers(), held = Promise.withResolvers();
  const update = db.update;
  db.update = async (...args)=>{ ready.resolve(); await held.promise; return update(...args); };
  const write = sid=>agent.runTool('tweak_params',{gameId:'one',speed:7},{},sid);
  const a = write('a');
  await ready.promise;
  const b = await write('b');
  held.resolve();
  assert.equal(b.ok,false);
  assert.match(b.error,/正在更新/);
  assert.equal((await a).ok,true);
  assert.equal((await write('b')).ok,true);
  assert.deepEqual(writes,['one','one']);
});

test('an unavailable checkpoint stops the first write', async t=>{
  const {send,service,writes} = studio(t,true);
  await send(preview);
  t.mock.method(service.memory,'save',()=>false);
  const r = await send('继续计划');
  assert.equal(r.creationPlan.steps[0].status,'failed');
  assert.match(r.reply,/保存进度/);
  assert.deepEqual(writes,[]);
});

test('read-only step never adopts an unrelated concurrent edit', async t=>{
  const {send,db,writes} = studio(t);
  const r = await send('自动试玩 3 秒，然后把玩家速度调到 8',{...target,onEvent:e=>{
    if (e.type==='tool_end' && e.tool==='play_test') db.update('one',{name:'外部修改'});
  }});
  assert.equal(r.creationPlan.steps[1].status,'failed');
  assert.deepEqual(writes,['one']);
});

test('stored run uses engine measurements and rejects stale writes at commit time',async t=>{
  const {GameService} = await import('../../backend/services/GameService.js');
  const dir = mkdtempSync(join(tmpdir(),'gp-run-'));
  const service = new GameService(dir);
  t.after(()=>{service.store.db?.close();rmSync(dir,{recursive:true,force:true});});
  const game = await service.create({name:'星潮',genre:'shooter',config:getTemplate('shooter').config});
  const r = await service.run(game.id);
  assert.equal(r.result.frames,180);
  assert.equal(r.result.seed,42);
  assert.ok(r.result.durationMs>0);
  assert.equal(await service.update(game.id,{runCount:50},game.updatedAt),null);
  const initialUpdate = service.update.bind(service);
  service.update = async (...args)=>{
    await initialUpdate(game.id,{name:'新版本'});
    return initialUpdate(...args);
  };
  await assert.rejects(service.run(game.id),{status:409});
  assert.equal((await service.getById(game.id)).runCount,1);
});

test('a malformed plan edit cannot fall through to direct execution',async t=>{
  const {send,writes} = studio(t);
  const start = await send(preview);
  const button = {planId:start.creationPlan.revision};
  assert.match((await send('把第 1 步改为创建射击游戏\n然后运行游戏',button)).reply,/一个步骤/);
  assert.match((await send('创建射击游戏',button)).reply,/失效/);
  assert.deepEqual(writes,[]);
});

test('design review edits a seeded playtest and survives a restart without re-planning',async t=>{
  const {send,restart,writes,games} = studio(t,true);
  const preview = await send('创作计划：创建一个平台跳跃游戏，穿越浮岛，然后应用像素复古主题');
  const {steps,revision} = preview.creationPlan;
  assert.deepEqual(steps.map(s=>s.action.name),['create_game','apply_style_theme','play_test']);
  assert.equal(steps[1].action.params.theme,'retro_pixel');
  const changed = await send('Update step 3',{planId:revision,planEdit:{index:2,params:{duration:2,seed:73}}});
  assert.notEqual(changed.creationPlan.revision,revision);
  assert.deepEqual(writes,[]);
  const result = await restart().send('Run plan',{planId:changed.creationPlan.revision});
  assert.equal(result.creationPlan.status,'completed');
  assert.equal(games.get(result.currentGameId).genre,'platformer');
  assert.equal(result.checks[0].seed,73);
  assert.equal(result.checks[0].duration,2);
});

test('local musical world plan turns editable event rules into a tested branching world',async t=>{
  const {send,writes,games} = studio(t);
  const {creationPlan} = await send('先规划创建织境「潮声」，每两次冲刺清空暗星并奏响风铃星芒，分支航路');
  const params = creationPlan.steps[0].action.params;
  assert.deepEqual(params.rules,[{when:'dash',then:'clear',every:2,voice:'bell',motion:'burst'}]);
  params.rules[0].every=3;
  await send('更新第 1 步参数',{planId:creationPlan.revision,planEdit:{index:0,params}});
  assert.deepEqual(writes,[]);
  const result = await send('执行计划');
  assert.equal(result.creationPlan.status,'completed');
  const world = games.get(result.currentGameId).config;
  assert.equal(world.weave.rules[0].every,3);
  assert.equal(world.voyage.length,3);
  assert.ok(result.checks[0].routes.total>=4);
});

test('a resumed playtest distinguishes observed events from rules outside the input window',async t=>{
  const {send} = studio(t);
  await send('先规划创建织境「潮声」，每三次冲刺清空暗星，每七次冲刺获得护盾');
  await send('执行下一步');
  const result = await send('继续计划');
  assert.equal(result.creationPlan.status,'completed');
  const [active,idle] = result.checks[0].ruleHits;
  assert.equal(active.firstFrame,121);
  assert.equal(active.hits,1);
  assert.equal(idle.firstFrame,null);
  assert.equal(idle.hits,0);
});

test('tuning a saved work retains its last playtest conditions and compares both versions', async t=>{
  const {send,writes}=studio(t);
  await send('自动试玩 2 秒，种子 75',target);
  const {creationPlan}=await send('先规划把玩家速度调到 7',target);
  assert.deepEqual(creationPlan.steps[1].action.params,{duration:2,seed:75});
  assert.deepEqual(writes,[]);
  const result=await send('执行计划',target);
  assert.equal(result.checks[0].before.frames,120);
  assert.equal(result.checks[0].after.frames,120);
  assert.equal(result.checks[0].seed,75);
  assert.deepEqual(writes,['one']);
});
