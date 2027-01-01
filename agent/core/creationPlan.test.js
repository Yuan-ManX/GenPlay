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

test('a chain can be rehearsed and edited before a single creation, even after restart',async t=>{
  const {send,writes,restart,games}=studio(t,true);
  const {creationPlan}=await send('Plan first create an adventure game, dash then crystal then dash then crystal within 1 second for a shield, on return bonus, ice star');
  const {params}=creationPlan.steps[0].action;
  assert.deepEqual(params.resonance.chain,['dash','crystal','dash','crystal']);
  assert.equal(params.resonance.returnGift,'bonus');
  const edit=resonance=>send('Edit step 1',{planId:creationPlan.revision,planEdit:{index:0,params:{...params,resonance}}});
  const invalid=await edit({...params.resonance,chain:['kill']});
  assert.equal(invalid.creationPlan.revision,creationPlan.revision);
  const changed=await edit({...params.resonance,span:3});
  assert.deepEqual(writes,[]);
  const result=await restart().send('Run plan',{planId:changed.creationPlan.revision});
  assert.equal(result.creationPlan.status,'completed');
  assert.deepEqual(writes,['create']);
  const config=games.get(result.currentGameId).config;
  assert.deepEqual(config.resonance,{...params.resonance,span:3});
  assert.equal(result.checks[0].resonance.matched,1);
  assert.equal(result.checks[0].resonance.returnMatched,1);
});

test('a partial branch plan keeps the original intact and rebinds its checks to the draft',async t=>{
  const {send,writes,games}=studio(t);
  const created=await send('创建一个冒险游戏，名叫「流星」，冲刺之后收集水晶获得护盾，重访加分，冰蓝星芒');
  assert.deepEqual(created.toolTrace.map(s=>s.tool),['create_game','play_test']);
  const original=structuredClone(games.get(created.currentGameId));
  const {creationPlan}=await send('先规划把共鸣限时改为2秒，重访回血');
  const rule={...original.config.resonance,span:2,returnGift:'repair'};
  assert.deepEqual(creationPlan.steps[0].action.params,rule);
  assert.deepEqual(writes,['create']);
  const first=await send('执行下一步');
  const id=first.creationPlan.gameId;
  assert.notEqual(id,original.id);
  assert.deepEqual(games.get(id).config.resonance,rule);
  const result=await send('继续计划',{selectedGameId:id});
  assert.equal(result.creationPlan.status,'completed');
  assert.equal(result.checks[0].id,id);
  assert.deepEqual(games.get(original.id),original);
  assert.deepEqual(writes,['create','create']);
});

test('action arrows are kept together and do not swallow subsequent playtest settings',async t=>{
  const {send,games}=studio(t);
  const preview=await send('先规划创建一个平台跳跃游戏，起跳 → 宝石，2秒内加分，然后自动试玩5秒，种子75');
  assert.deepEqual(preview.creationPlan.steps.map(s=>s.action.name),['create_game','play_test']);
  const result=await send('执行计划');
  assert.equal(result.checks[0].seed,75);
  assert.deepEqual(games.get(result.currentGameId).config.resonance.chain,['jump','gem']);
});

test('tested changes become a reviewable branch only on the measured version',async t=>{
  const {send,writes,games,db}=studio(t);
  const created=await send('创建一个冒险游戏，冲刺 → 水晶 → 冲刺 → 水晶，1秒内获得护盾，重访加分，然后自动试玩 3 秒，种子 75');
  const id=created.currentGameId;
  const trial=created.checks[0].resonance;
  assert.equal(trial.matched,0);
  const review=await send('先规划试跑建议',{selectedGameId:id});
  const [fork,play]=review.creationPlan.steps;
  assert.equal(fork.action.name,'forge_resonance');
  assert.equal(fork.action.params.span,trial.alternative.span);
  assert.equal(fork.action.params.returnGift,'bonus');
  assert.deepEqual(play.action.params,{seed:75,duration:3});
  assert.deepEqual(writes,['create']);
  const result=await send('执行计划',{selectedGameId:id});
  assert.notEqual(result.currentGameId,id);
  assert.equal(result.checks[0].resonance.matched,trial.alternative.matched);
  assert.equal(games.get(id).config.resonance.span,1);
  await db.update(id,{name:'New revision'});
  const stale=await send('Plan first: tested change',{selectedGameId:id});
  assert.match(stale.reply,/重新自动试玩/);
  assert.deepEqual(writes,['create','create',id]);
});

test('the full plan plays in a disposable studio and matches the saved game and checks',async t=>{
  const {send,service,writes,games}=studio(t);
  const {creationPlan}=await send(preview);
  const req={sessionId:'s',planId:creationPlan.revision};
  const trial=await service.rehearse(req);
  assert.equal(trial.ok,true);
  assert.equal(trial.game.id,undefined);
  assert.equal(trial.before.config.player.speed,4.6);
  assert.equal(trial.game.config.player.speed,6);
  assert.equal(trial.game.config.enemy.speed,2);
  assert.equal(trial.check.seed,75);
  assert.equal(trial.check.frames,300);
  assert.deepEqual(writes,[]);
  assert.deepEqual(await service.rehearse(req),trial);
  const result=await send('执行计划',{planId:req.planId});
  assert.deepEqual(games.get(result.currentGameId).config,trial.game.config);
  assert.equal(result.checks[0].after.score,trial.check.score);
  assert.equal((await service.rehearse(req)).ok,false);
});

test('rehearsing an existing game leaves its version and its original values unchanged',async t=>{
  const {send,service,games,writes,db}=studio(t);
  const original=structuredClone(games.get('one'));
  const {creationPlan}=await send('先规划把玩家速度调到 7',target);
  const req={sessionId:'s',planId:creationPlan.revision};
  const trial=await service.rehearse(req);
  assert.equal(trial.game.config.player.speed,7);
  assert.deepEqual(trial.before.config,original.config);
  assert.deepEqual(games.get('one'),original);
  assert.deepEqual(writes,[]);
  await db.update('one',{name:'Another revision'});
  assert.equal((await service.rehearse(req)).ok,false);
});

test('the rehearsal and the final draft use the same branch rule and visual theme',async t=>{
  const {send,service,writes,games}=studio(t);
  const {creationPlan}=await send('先规划创建一个冒险游戏，名叫「霜迹」，冲刺后拾取水晶获得护盾，重访加分，冰蓝星芒，然后应用深海主题');
  const trial=await service.rehearse({sessionId:'s',planId:creationPlan.revision});
  assert.equal(trial.game.theme.name,'深海秘境');
  assert.deepEqual(writes,[]);
  const result=await send('执行计划');
  const game=games.get(result.currentGameId);
  assert.deepEqual(game.theme,trial.game.theme);
  assert.deepEqual(game.config,trial.game.config);
  assert.equal(result.checks[0].resonance.matched,trial.check.resonance.matched);
  const fork=await send('先规划把共鸣限时改为2秒');
  const branch=await service.rehearse({sessionId:'s',planId:fork.creationPlan.revision});
  assert.equal(branch.game.config.resonance.span,2);
  assert.equal(branch.before.config.resonance.span,4);
  assert.equal(games.size,3);
});

test('an opening study proposes a reproducible tuning plan and waits for approval',async t=>{
  const {send,service,games,writes}=studio(t);
  const game=games.get('one');
  Object.assign(game,{genre:'snake',config:structuredClone(getTemplate('snake').config)});
  const original=structuredClone(game.config);
  const {creationPlan:plan,toolTrace}=await send('Optimize opening',target);
  assert.deepEqual(toolTrace,[{tool:'study_opening',ok:true}]);
  assert.equal(plan.status,'ready');
  const {choice,base,validation}=plan.opening;
  assert.ok(choice.trial.median<base.median && choice.validation.median<validation.median);
  assert.equal(plan.steps[0].action.params.snakeSpeed,choice.value);
  const {game:draft,opening}=await service.rehearse({sessionId:'s',planId:plan.revision});
  assert.equal(opening,undefined);
  assert.deepEqual(draft.config,{...original,snake:{...original.snake,speed:choice.value}});
  assert.deepEqual(writes,[]);
  assert.deepEqual(game.config,original);
  const result=await send('执行计划',{planId:plan.revision});
  assert.equal(result.creationPlan.status,'completed');
  assert.deepEqual(games.get('one').config,draft.config);
  assert.deepEqual(writes,['one']);
});

test('adopting a rehearsal suggestion checks the revision and proposal before appending a pending action',async t=>{
  const {send,service,writes,games}=studio(t);
  const {creationPlan}=await send('先规划创建一个贪吃蛇游戏，名叫「游蛇」');
  const req={sessionId:'s',planId:creationPlan.revision};
  const {opening}=await service.rehearse(req);
  const adopt=value=>send('将开局建议加入计划',{...req,planEdit:{opening:{param:opening.param,value}}});
  assert.equal((await adopt(1)).creationPlan.revision,req.planId);
  const {creationPlan:plan}=await adopt(opening.choice.value);
  assert.deepEqual(plan.opening,opening);
  assert.equal(plan.steps.at(-2).action.params.snakeSpeed,opening.choice.value);
  assert.equal(plan.steps.at(-1).action.name,'play_test');
  assert.match((await adopt(opening.choice.value)).reply,/旧计划/);
  assert.deepEqual(writes,[]);
  const changed=await send('修改',{planId:plan.revision,planEdit:{index:1,params:{snakeSpeed:9}}});
  assert.equal(changed.creationPlan.opening,undefined);
  await send('执行计划',{planId:changed.creationPlan.revision});
  assert.equal(games.get('game_2').config.snake.speed,9);
});

test('a model cannot follow an opening study with an unreviewed tuning action',async t=>{
  const {send,agent,writes}=studio(t);
  agent.provider.apiKey='stub';
  let calls=0;
  agent.provider.planTurn=async (messages,tools)=>{
    if (++calls===1) return {fullText:'',calls:[
      {id:'s',name:'study_opening',args:{}},{id:'t',name:'tweak_params',args:{speed:9}},
    ]};
    assert.deepEqual(tools,[]);
    assert.equal(JSON.parse(messages.at(-1).content).opening.base.runs.length,3);
    return {fullText:'',calls:[{id:'t2',name:'tweak_params',args:{speed:9}}]};
  };
  const result=await send('Compare time to first kill',target);
  assert.equal(calls,2);
  assert.equal(result.opening.genre,'shooter');
  assert.match(result.reply,/核对结果/);
  assert.deepEqual(writes,[]);
});

test('a model study and the local command share the same persisted, editable proposal',async t=>{
  const {send,agent,writes,games,restart}=studio(t,true);
  Object.assign(games.get('one'),{genre:'breakout',config:structuredClone(getTemplate('breakout').config)});
  agent.provider.apiKey='stub';
  let calls=0;
  agent.provider.planTurn=async ()=>++calls===1
    ? {fullText:'',calls:[{id:'s',name:'study_opening',args:{seed:42}}]}
    : {fullText:'Measured the first brick.',calls:[]};
  const result=await send('Study the first few seconds',target);
  const plan=result.creationPlan;
  assert.equal(plan.status,'ready');
  assert.equal(plan.steps[0].action.params.ballSpeed,plan.opening.choice.value);
  const restored=restart();
  const current=await restored.send('查看计划');
  assert.deepEqual(current.creationPlan,plan);
  assert.deepEqual(writes,[]);
  const draft=await restored.service.rehearse({sessionId:'s',planId:plan.revision});
  assert.equal(draft.game.config.ball.speed,plan.opening.choice.value);
  assert.deepEqual(writes,[]);
});

test('adopting an opening change edits the last tuning step without overriding it later',async t=>{
  const {send,service,writes,games}=studio(t);
  Object.assign(games.get('one'),{genre:'adventure',config:structuredClone(getTemplate('adventure').config)});
  const {creationPlan}=await send('先规划把玩家速度调到 4.6',target);
  const req={sessionId:'s',planId:creationPlan.revision};
  const {opening}=await service.rehearse(req);
  const result=await send('将开局建议加入计划',{...req,planEdit:{opening:{param:opening.param,value:opening.choice.value}}});
  assert.equal(result.creationPlan.steps.length,2);
  assert.equal(result.creationPlan.steps[0].action.params.speed,opening.choice.value);
  assert.deepEqual(writes,[]);
});

async function recordOpening(studio,frames=120) {
  const game=studio.games.get('one');
  Object.assign(game,{genre:'breakout',config:structuredClone(getTemplate('breakout').config)});
  const result=await studio.agent.runEditorTool('compare_feel',{
    gameId:'one',seed:42,recording:{updatedAt:game.updatedAt,tape:Array(frames).fill(4)},
  },'s');
  assert.ok(result.replayId);
  return result.replayId;
}

test('recorded outcomes change the winning setting and survive a studio restart',async t=>{
  const original=studio(t,true);
  await recordOpening(original);
  original.service.memory.save();
  const {agent,send,writes,service}=original.restart();
  const events=[];
  const result=await send('按实玩优化开局',{...target,onEvent:e=>events.push(e)});
  const study=result.creationPlan.opening;
  assert.equal(study.choice.value,4.4);
  assert.equal(study.replay.rounds[0].base.first,50);
  assert.equal(study.replay.rounds[0].next.first,45);
  assert.equal(study.replay.regressions,0);
  assert.equal(study.replay.excluded.value,5.2);
  assert.equal(study.replay.excluded.rounds[0].next.frame,104);
  assert.deepEqual([...new Set(events.filter(e=>e.type==='tool_progress').map(e=>e.stage))],
    ['variants','replays','validation']);
  const other=await agent.runEditorTool('study_opening',{gameId:'one'},'other');
  assert.equal(other.opening.choice.value,5.2);
  assert.equal(other.opening.replay,undefined);
  const draft=await service.rehearse({sessionId:'s',planId:result.creationPlan.revision});
  assert.equal(draft.game.config.ball.speed,4.4);
  assert.deepEqual(writes,[]);
});

test('replay requests require a recording of the current game revision in this session',async t=>{
  const s=studio(t);
  await recordOpening(s);
  const request=(gameId,sessionId)=>s.agent.runEditorTool('study_opening',{gameId,requireReplay:true},sessionId);
  assert.equal((await request('two','s')).ok,false);
  assert.equal((await request('one','other')).ok,false);
  await s.db.update('one',{name:'New version'});
  const result=await s.send('Optimize from replays',target);
  assert.equal(result.creationPlan,undefined);
  assert.match(result.reply,/录一局/);
  await recordOpening(s);
  s.service.reset('s');
  assert.equal((await request('one','s')).ok,false);
});

test('online review takes priority over speculative edits and reports progress through the kernel',async t=>{
  const s=studio(t);
  await recordOpening(s);
  const events=[];
  s.agent.provider.apiKey='stub';
  let calls=0;
  s.agent.provider.planTurn=async (messages,tools)=>{
    if (++calls===1) return {fullText:'',calls:[
      {id:'before',name:'tweak_params',args:{ballSpeed:7}},
      {id:'study',name:'study_opening',args:{requireReplay:true}},
      {id:'after',name:'tweak_params',args:{ballSpeed:8}},
    ]};
    assert.equal(JSON.parse(messages.at(-1).content).opening.replay.gains,1);
    assert.deepEqual(tools,[]);
    return {fullText:'Review the replay.',calls:[]};
  };
  const result=await s.send('Check the first brick in my recording',{...target,onEvent:e=>events.push(e)});
  assert.equal(result.reply,'Review the replay.');
  assert.equal(result.creationPlan.opening.choice.value,4.4);
  assert.ok(events.some(e=>e.type==='tool_progress' && e.stage==='replays'));
  assert.deepEqual(s.writes,[]);
});

test('an older replay cannot draft a plan from a newer recording of the same game',async t=>{
  const s=studio(t);
  const earlier=await recordOpening(s,90);
  const current=await recordOpening(s,120);
  const review=replayId=>s.send('按实玩优化开局',{...target,planEdit:{replayId}});
  assert.match((await review(earlier)).reply,/录制已更新/);
  assert.equal(s.service.memory.getPlan('s'),null);
  assert.equal((await review(current)).creationPlan.opening.choice.value,4.4);
  assert.deepEqual(s.writes,[]);
});

test('one early loss vetoes gains in another recording and validation uses an unseen seed',async t=>{
  const s=studio(t);
  await recordOpening(s);
  const game=s.games.get('one');
  const {createLane}=await import('../../web/src/gameplay/trials.js');
  const lane=createLane('breakout',game,1379);
  const tape=[];
  while (!lane.state.over && tape.length<120) { lane.step({launch:true}); tape.push(4); }
  const recorded=await s.agent.runEditorTool('compare_feel',{gameId:'one',seed:1379,
    recording:{updatedAt:game.updatedAt,tape,previous:[{seed:42,tape:Array(90).fill(4)}]}},'s');
  assert.ok(recorded.replayId);
  const result=await s.send('按实玩优化开局',target);
  assert.equal(result.creationPlan,undefined);
  assert.equal(result.opening.choice,null);
  assert.equal(result.opening.reason,'replayLoss');
  assert.deepEqual(result.opening.replay.rounds.map(r=>r.outcome),['faster','worse']);
  assert.ok(![42,1379].includes(result.opening.validation.seed));
  assert.deepEqual(s.writes,[]);
});

async function recordCampaign(s) {
  const game=s.games.get('one');
  Object.assign(game,{genre:'adventure',config:structuredClone(getTemplate('adventure').config)});
  const tape=Array.from({length:140},(_,i)=>8+(i%85===0 ? 16 : 0));
  return s.agent.runEditorTool('compare_feel',{gameId:'one',seed:42,
    recording:{updatedAt:game.updatedAt,tape}},'s');
}

test('two-visit branch survives restart, rehearses in private, then creates a separate playable game',async t=>{
  const s=studio(t,true);
  const recorded=await recordCampaign(s);
  assert.equal(recorded.branches.length,3);
  const original=structuredClone(s.games.get('one'));
  s.service.memory.save();
  const {send,service,writes,games}=s.restart();
  const result=await send('Branch from replays',{...target,planEdit:{replayId:recorded.replayId,option:1}});
  const {branch,steps,revision}=result.creationPlan;
  assert.deepEqual(branch.rule.chain,['dash','crystal']);
  assert.deepEqual(branch.rule.returnChain,['dash','crystal','dash']);
  assert.equal(branch.trials[0].first,35);
  assert.equal(branch.trials[0].returnFirst,86);
  assert.notEqual(branch.simulation.seed,branch.trials[0].seed);
  assert.deepEqual(steps.map(s=>s.action.name),['forge_resonance','play_test']);
  const draft=await service.rehearse({sessionId:'s',planId:revision});
  assert.deepEqual(draft.game.config.resonance,branch.rule);
  assert.equal(draft.opening,undefined);
  assert.deepEqual(writes,[]);
  const saved=await send('执行计划',{planId:revision});
  assert.equal(saved.creationPlan.status,'completed');
  assert.deepEqual(writes,['create']);
  assert.deepEqual(games.get('one'),original);
  assert.deepEqual(games.get(saved.currentGameId).config,draft.game.config);
});

test('branch choices bind to the recording, game revision and session, then invalidate evidence on edits',async t=>{
  const s=studio(t);
  const first=await recordCampaign(s);
  const next=await recordCampaign(s);
  const review=replayId=>s.send('从实玩生成分支',{...target,planEdit:{replayId,option:2}});
  assert.match((await review(first.replayId)).reply,/录制已更新/);
  const missing=await s.agent.runEditorTool('study_branch',{gameId:'one'},'different');
  assert.equal(missing.ok,false);
  const {creationPlan}=await review(next.replayId);
  assert.equal(creationPlan.branch.option,2);
  const update=params=>s.send('更新',{planId:creationPlan.revision,planEdit:{index:0,params}});
  const rule=creationPlan.branch.rule;
  assert.equal((await update({...rule,returnChain:['kill']})).creationPlan.revision,creationPlan.revision);
  const edited=await update({...rule,returnChain:['crystal','dash']});
  assert.equal(edited.creationPlan.branch,undefined);
  await s.db.update('one',{name:'Revised'});
  assert.equal((await s.send('执行计划')).creationPlan.status,'stale');
  assert.equal((await s.agent.runEditorTool('study_branch',{gameId:'one'},'s')).ok,false);
  assert.deepEqual(s.writes,['one']);
});

test('model picks a verified progression without speculative writes or additional tool calls',async t=>{
  const s=studio(t);
  await recordCampaign(s);
  s.agent.provider.apiKey='stub';
  let calls=0;
  s.agent.provider.planTurn=async (messages,tools)=>{
    if (++calls===1) return {fullText:'',calls:[
      {id:'before',name:'tweak_params',args:{speed:7}},
      {id:'study',name:'study_branch',args:{prefer:'charge'}},
      {id:'after',name:'forge_resonance',args:{chain:['dash']}},
    ]};
    assert.deepEqual(tools,[]);
    const report=JSON.parse(messages.at(-1).content);
    assert.equal(report.branch.rule.gift,'charge');
    assert.ok(report.branch.trials[0].returnFirst);
    return {fullText:'Review this branch.',calls:[]};
  };
  const result=await s.send('Use recorded actions to propose a recharge combo',target);
  assert.equal(result.reply,'Review this branch.');
  assert.equal(result.creationPlan.branch.option,2);
  assert.deepEqual(result.toolTrace,[{tool:'study_branch',ok:true}]);
  assert.deepEqual(s.writes,[]);
});

test('a companion draft survives restart and rehearsal uses the edited keys before a single write',async t=>{
  const s=studio(t,true);
  const result=await s.send('添加一个冰蓝的动态伙伴',target);
  const {steps,revision}=result.creationPlan;
  const spec=structuredClone(steps[0].action.params.spec);
  assert.equal(spec.palette,'frost');
  spec.clips.score.keys[1].lift=16;
  const edited=await s.send('edit',{planId:revision,planEdit:{index:0,params:{spec}}});
  const planId=edited.creationPlan.revision;
  assert.notEqual(planId,revision);
  const {service,send,games,writes}=s.restart();
  const draft=await service.rehearse({sessionId:'s',planId});
  assert.equal(draft.before.config.companion,undefined);
  assert.deepEqual(draft.game.config.companion,spec);
  assert.equal(draft.check.companion.first.idle,0);
  assert.deepEqual(writes,[]);
  const run=await send('执行计划',{planId});
  assert.equal(run.creationPlan.status,'completed');
  assert.deepEqual(run.checks[0].companion,draft.check.companion);
  assert.deepEqual(games.get('one').config.companion,spec);
  assert.deepEqual(writes,['one']);
  const next=await send('动态伙伴',target);
  assert.deepEqual(next.creationPlan.steps[0].action.params.spec,spec);
});

test('native animation tool accepts a single authored clip and ends the batch for review',async t=>{
  const s=studio(t);
  s.agent.provider.apiKey='stub';
  const clip={duration:25,ease:'linear',keys:[{at:0,lift:0,tilt:0,wings:10,glow:10},
    {at:100,lift:25,tilt:8,wings:90,glow:90}]};
  let calls=0;
  s.agent.provider.planTurn=async (messages,tools)=>{
    if (++calls===1) {
      assert.ok(tools.find(x=>x.name==='animate_companion')?.parameters.properties.clip);
      return {fullText:'',calls:[
        {id:'clip',name:'animate_companion',args:{event:'score',clip,palette:'mint'}},
        {id:'extra',name:'tweak_params',args:{speed:10}},
      ]};
    }
    assert.deepEqual(tools,[]);
    return {fullText:'Review the fox.',calls:[]};
  };
  const result=await s.send('Make the companion lift up on score',target);
  assert.deepEqual(result.toolTrace,[{tool:'animate_companion',ok:true}]);
  assert.deepEqual(result.creationPlan.steps[0].action.params.spec.clips.score,clip);
  assert.deepEqual(s.writes,[]);
});

test('local design can pair a new game with motion and retime one reaction later',async t=>{
  const {send,service,games,writes}=studio(t);
  const result=await send('先规划创建一个冒险游戏，然后添加一个冰蓝动态伙伴');
  const {revision,steps}=result.creationPlan;
  assert.deepEqual(steps.map(s=>s.action?.name),['create_game','animate_companion','play_test']);
  const draft=await service.rehearse({sessionId:'s',planId:revision});
  assert.equal(draft.game.config.companion.palette,'frost');
  assert.deepEqual(writes,[]);
  const {creationPlan}=await send('执行计划',{planId:revision});
  const id=creationPlan.gameId;
  assert.equal(creationPlan.status,'completed');
  assert.deepEqual(writes,['create',id]);
  const before=games.get(id).config.companion;
  const update=await send('把得分动作调到 0.6 秒',{selectedGameId:id});
  const spec=update.creationPlan.steps[0].action.params.spec;
  const expected=structuredClone(before);
  expected.clips.score.duration=36;
  assert.deepEqual(spec,expected);
  assert.equal(before.clips.score.duration,48);
});

test('a malformed clip can be corrected once within the same native review turn',async t=>{
  const s=studio(t);
  s.agent.provider.apiKey='stub';
  let calls=0;
  const schemas=[];
  const key=at=>({at,lift:0,tilt:0,wings:32,glow:27});
  s.agent.provider.planTurn=async (messages,tools)=>{
    schemas.push(tools.map(t=>t.name));
    if (calls++===0) return {fullText:'',calls:[{id:'attempt',name:'animate_companion',args:{
      event:'idle',clip:{duration:80,ease:'smooth',keys:[key(0),key(50),key(50),key(100)]},
    }}]};
    if (calls===2) return {fullText:'',calls:[
      {id:'prefix',name:'create_game',args:{genre:'racing',description:'Race'}},
      {id:'correct',name:'animate_companion',args:{
        event:'idle',clip:{duration:80,ease:'smooth',keys:[key(0),key(50),key(100)]},
      }},
    ]};
    return {fullText:'Updated.',calls:[]};
  };
  const result=await s.send('Give the companion a slower idle animation',target);
  assert.deepEqual(schemas.slice(1),[['animate_companion'],[]]);
  assert.deepEqual(result.creationPlan.steps[0].action.params.spec.clips.idle.keys.map(k=>k.at),[0,50,100]);
  assert.deepEqual(s.writes,[]);
});

test('a new phase adventure and companion rehearse as a single playable draft before saving',async t=>{
  const s=studio(t);
  const {creationPlan:plan}=await s.send('先规划创建3间双相遗迹，种子 78，然后添加一个冰蓝动态伙伴');
  assert.deepEqual(plan.steps.map(step=>step.action.name),['create_game','design_rooms','animate_companion','play_test']);
  const preview=await s.service.rehearse({sessionId:'s',planId:plan.revision});
  assert.equal(preview.game.config.phaseRooms.length,3);
  assert.equal(preview.game.config.companion.palette,'frost');
  assert.equal(preview.check.guide.won,true);
  assert.equal(preview.check.guide.flips,6);
  assert.deepEqual(s.writes,[]);
  const saved=await s.send('执行计划',{planId:plan.revision});
  assert.deepEqual(saved.checks[0].guide,preview.check.guide);
  const game=s.games.get(saved.currentGameId);
  assert.deepEqual(game.config,preview.game.config);
  const next=await s.send('重绘第 2 间，种子 3',{selectedGameId:game.id});
  const {rooms}=next.creationPlan.steps[0].action.params;
  assert.deepEqual(rooms[0],game.config.phaseRooms[0]);
  assert.notDeepEqual(rooms[1],game.config.phaseRooms[1]);
  assert.deepEqual(rooms[2],game.config.phaseRooms[2]);
});

test('level generation on an existing adventure offers an editable map and runs real pointer controls',async t=>{
  const s=studio(t);
  const game=s.games.get('one');
  Object.assign(game,{genre:'adventure',config:structuredClone(getTemplate('adventure').config)});
  const events=[];
  const result=await s.send('生成3个程序化关卡',{...target,onEvent:e=>events.push(e)});
  assert.deepEqual(result.toolTrace,[{tool:'design_rooms',ok:true}]);
  assert.deepEqual(events.filter(e=>e.type==='tool_progress').map(e=>e.completed),[1,2,3]);
  const {revision,steps}=result.creationPlan;
  const rooms=structuredClone(steps[0].action.params.rooms);
  const bad=[['@.#..*..>','..#......','..#......','..#......','..#......']];
  const edit=rows=>s.send('edit',{planId:revision,planEdit:{index:0,params:{rooms:rows}}});
  const blocked=await edit(bad);
  assert.equal(blocked.creationPlan.revision,revision);
  assert.match(blocked.reply,/无法集齐/);
  rooms.reverse();
  const changed=await edit(rooms);
  assert.deepEqual(s.writes,[]);
  const run=await s.send('Run plan',{planId:changed.creationPlan.revision});
  assert.deepEqual(s.games.get('one').config.phaseRooms,rooms);
  assert.equal(run.checks[0].guide.cleared,3);
  assert.deepEqual(s.games.get('one').config.player,game.config.player);
});

test('one native repair opens a blocked tile, replays the exact map and preserves a reviewable draft',async t=>{
  const s=studio(t);
  Object.assign(s.games.get('one'),{genre:'adventure',config:structuredClone(getTemplate('adventure').config)});
  s.agent.provider.apiKey='stub';
  const rooms=[['@.#..*..>','..#......','..#......','..#......','..#......']];
  const traces=[];
  s.agent.provider.planTurn=async (messages,tools)=>{
    traces.push({messages,tools});
    return traces.length===1 ? {fullText:'',calls:[
      {id:'map',name:'design_rooms',args:{rooms}},
      {id:'tune',name:'tweak_params',args:{speed:7}},
    ]} : {fullText:'Map ready for review.',calls:[]};
  };
  const result=await s.send('Build an adventure map with a short path',target);
  assert.deepEqual(result.toolTrace,[{tool:'design_rooms',ok:false},{tool:'design_rooms',ok:true}]);
  assert.deepEqual(s.writes,[]);
  assert.equal(traces.length,2);
  assert.deepEqual(traces[1].tools,[]);
  const reports=traces[1].messages.filter(m=>m.role==='tool');
  assert.equal(reports.length,2);
  assert.notEqual(reports[0].tool_call_id,reports[1].tool_call_id);
  assert.equal(JSON.parse(reports[1].content).guide.won,true);
  assert.deepEqual(result.creationPlan.tileFix,{room:1,row:1,column:3,tile:'.'});
  const next=result.creationPlan.steps[0].action.params.rooms[0];
  assert.deepEqual(next,['@....*..>',...rooms[0].slice(1)]);
  assert.deepEqual(s.games.get('one').config.phaseRooms,undefined);
});

test('a fatal plan rehearsal proposes one measured guard move and rechecks the change before adoption',async t=>{
  const s=studio(t);
  const config={...getTemplate('adventure').config,player:{hp:1,speed:4.6}};
  Object.assign(s.games.get('one'),{genre:'adventure',config});
  const {creationPlan:base}=await s.send('设计双相遗迹',target);
  const rooms=[['@..!..*.>',...Array(4).fill('.........')]];
  const view={sky:'tide',pitch:45,yaw:-15,move:'follow'};
  const {creationPlan}=await s.send('edit',{planId:base.revision,planEdit:{index:0,params:{rooms,view}}});
  const planId=creationPlan.revision;
  const {patrol,game,check}=await s.service.rehearse({sessionId:'s',planId});
  assert.equal(check.guide.won,false);
  assert.equal(check.guide.beats.at(-1).event,'loss');
  assert.equal(patrol.guide.won,true);
  assert.equal(patrol.change.loss,check.guide.frames);
  assert.equal(patrol.change.from,3);
  assert.equal(patrol.change.to,12);
  assert.deepEqual(game.config.phaseRooms,rooms);
  assert.equal(patrol.rooms[0].join('').split('!').length,2);
  const adopted=await s.send('采用守卫调整',{planId,planEdit:{patrol:patrol.change}});
  assert.notEqual(adopted.creationPlan.revision,planId);
  assert.deepEqual(adopted.creationPlan.steps[0].action.params,{rooms:patrol.rooms,view});
  assert.deepEqual(s.writes,[]);
  const saved=await s.send('Run plan',{planId:adopted.creationPlan.revision});
  assert.deepEqual(saved.checks[0].guide,patrol.guide);
  assert.equal(s.games.get('one').config.player.hp,1);
  const keep=await s.send('优化守卫路线',target);
  assert.ok(!keep.creationPlan);
  assert.deepEqual(s.writes,['one']);
});

test('3D map creation, camera-only edits and returning to flat keep the exact layout',async t=>{
  const s=studio(t);
  const {creationPlan}=await s.send('Create 4 dusk 3D phase rooms, seed 83 then add a mint motion companion');
  assert.equal(creationPlan.steps[1].action.params.view.sky,'dusk');
  const saved=await s.send('Run plan',{planId:creationPlan.revision});
  const id=saved.currentGameId;
  const {phaseRooms,companion}=s.games.get(id).config;
  assert.equal(phaseRooms.length,4);
  for (const [prompt,sky] of [['切换到潮汐3D视角','tide'],['Switch to 2D view',undefined]]) {
    const draft=await s.send(prompt,{selectedGameId:id});
    const apply=await s.send('Run plan',{planId:draft.creationPlan.revision});
    assert.equal(apply.creationPlan.status,'completed');
    const cfg=s.games.get(id).config;
    assert.equal(cfg.diorama?.sky,sky);
    assert.deepEqual(cfg.phaseRooms,phaseRooms);
    assert.deepEqual(cfg.companion,companion);
  }
});

test('native review exposes measured patrol progress and a concise replay to the model',async t=>{
  const s=studio(t);
  const config={...getTemplate('adventure').config,player:{hp:1,speed:4.6},
    phaseRooms:[['@..!..*.>',...Array(4).fill('.........')]]};
  Object.assign(s.games.get('one'),{genre:'adventure',config});
  const progress=[];
  let feedback;
  s.agent.provider.apiKey='stub';
  s.agent.provider.planTurn=async (messages,schemas)=>{
    const response=messages.find(m=>m.role==='tool');
    if (!response) return {fullText:'',calls:[{id:'patrol',name:'design_rooms',args:{tunePatrols:true}}]};
    assert.deepEqual(schemas,[]);
    feedback=JSON.parse(response.content);
    return {fullText:'The route now clears.',calls:[]};
  };
  const draft=await s.send('Review patrols in my adventure',{...target,onEvent:e=>{
    if(e.type==='tool_progress' && e.stage==='patrols') progress.push(e.completed);
  }});
  assert.deepEqual(progress,[1,2]);
  assert.equal(feedback.guide.won,true);
  assert.equal(feedback.guide.beats,undefined);
  assert.deepEqual(feedback.patrol,draft.creationPlan.patrol);
  assert.deepEqual(s.writes,[]);
});

test('the board can submit an unsaved patrol layout and the search can decline a losing adjustment',async t=>{
  const s=studio(t);
  const config={...getTemplate('adventure').config,player:{hp:1,speed:4.6}};
  Object.assign(s.games.get('one'),{genre:'adventure',config});
  const draft=rows=>s.send('优化守卫路线',{...target,planEdit:{patrolStudy:{rooms:[rows],view:{sky:'frost'}}}});
  const walls=await draft(['@..!..*.>',...Array(4).fill('#########')]);
  assert.ok(!walls.creationPlan);
  const open=await draft(['@..!..*.>',...Array(4).fill('.........')]);
  assert.equal(open.creationPlan.steps[0].action.params.view.sky,'frost');
  assert.equal(open.creationPlan.patrol.guard,'!');
  assert.deepEqual(s.writes,[]);
  assert.equal(config.phaseRooms,undefined);
});

test('measured track survives a restart and becomes a separate draft only on approval',async t=>{
  const s=studio(t,true);
  const game=s.games.get('one');
  Object.assign(game,{genre:'racing',config:structuredClone(getTemplate('racing').config)});
  const source=structuredClone(game);
  const result=await s.agent.runEditorTool('compare_feel',{
    gameId:'one',seed:42,recording:{updatedAt:game.updatedAt,tape:[1,...Array(129).fill(0)]},
  },'s');
  const {before,after}=result.sprint.trials[0];
  assert.equal(before.frame,130);
  assert.equal(before.status,'结束');
  assert.equal(after.frame,before.frame);
  assert.notEqual(after.status,'结束');
  assert.notEqual(after.status,'通关');
  assert.equal(after.collected,1);
  s.agent.memory.save();
  const {send,service}=s.restart();
  const {creationPlan:plan}=await send('Build track from replays',{...target,planEdit:{replayId:result.replayId}});
  assert.deepEqual(plan.sprint.trials,[{before,after}]);
  const planId=plan.revision;
  const draft=await service.rehearse({sessionId:'s',planId});
  assert.deepEqual(draft.game.config.sprint,result.sprint.track);
  assert.equal(draft.sprintProof.perfect,3);
  assert.deepEqual(s.writes,[]);
  const saved=await send('执行计划',{planId});
  assert.equal(saved.currentGameId,'game_2');
  assert.deepEqual(s.games.get(saved.currentGameId).config,draft.game.config);
  assert.deepEqual(s.games.get('one'),source);
  assert.deepEqual(s.writes,['create']);
});

test('track edits and companion rehearsal stay on the newly created game',async t=>{
  const s=studio(t);
  const {creationPlan:plan}=await s.send('Create a sunset sprint, seed 4399 then add an ember motion companion',target);
  assert.deepEqual(plan.steps.map(step=>step.action.name),['design_sprint','animate_companion','play_test']);
  const track={...plan.steps[0].action.params.track,sky:'midnight',beat:39};
  const edit=await s.send('edit',{planId:plan.revision,planEdit:{index:0,params:{track}}});
  const planId=edit.creationPlan.revision;
  const draft=await s.service.rehearse({sessionId:'s',planId});
  assert.deepEqual(draft.game.config.sprint,track);
  assert.equal(draft.game.config.companion.palette,'ember');
  assert.deepEqual(draft.sprintProof.runs.map(r=>r.collected),[18,18,18]);
  assert.deepEqual(s.writes,[]);
  const saved=await s.send('执行计划',{planId});
  assert.deepEqual(s.writes,['create','game_2']);
  assert.deepEqual(s.games.get(saved.currentGameId).config,draft.game.config);
  assert.equal(s.games.get('one').genre,'shooter');
});

test('a model-proposed racing course returns driving results and waits for review',async t=>{
  const s=studio(t);
  s.agent.provider.apiKey='stub';
  const traces=[];
  s.agent.provider.planTurn=async (messages,tools)=>{
    traces.push({messages,tools});
    return traces.length===1 ? {fullText:'',calls:[
      {id:'course',name:'design_sprint',args:{fresh:true,seed:4399}},
      {id:'edit',name:'tweak_params',args:{speed:7}},
    ]} : {fullText:'Review track.',calls:[]};
  };
  const result=await s.send('Build a coastal racing course with orange skies',target);
  assert.deepEqual(result.toolTrace,[{tool:'design_sprint',ok:true}]);
  assert.deepEqual(traces[1].tools,[]);
  const report=traces[1].messages.find(m=>m.role==='tool');
  assert.equal(JSON.parse(report.content).sprint.perfect,3);
  assert.equal(result.creationPlan.steps[0].action.params.track.rows.length,18);
  assert.deepEqual(s.writes,[]);
});

test('three recorded drives repair only the damaged rows and preserve the safe route',async t=>{
  const s=studio(t);
  const game=s.games.get('one');
  const track={sky:'lagoon',beat:45,rows:Array(18).fill('#*.')};
  const config={...structuredClone(getTemplate('racing').config),sprint:structuredClone(track)};
  Object.assign(game,{genre:'racing',config});
  const tape=(initial,length)=>[initial,...Array(length-1).fill(0)];
  const second=tape(2,164);
  second[149]=second[151]=1;
  const result=await s.agent.runEditorTool('compare_feel',{gameId:'one',seed:42,recording:{
    updatedAt:game.updatedAt,previous:[{seed:40,tape:tape(1,119)},{seed:41,tape:second}],tape:tape(2,164),
  }},'s');
  const {changedRows,trials,track:candidate,rescued,proof}=result.sprint;
  assert.deepEqual(changedRows,[1,2]);
  assert.equal(rescued,2);
  assert.equal(proof.perfect,3);
  assert.deepEqual(trials.map(r=>r.after.status),['进行中','进行中','进行中']);
  assert.deepEqual({...candidate,rows:candidate.rows.slice(2)},{...track,rows:track.rows.slice(2)});
  const review=await s.send('从实玩生成赛道',{...target,planEdit:{replayId:result.replayId}});
  assert.deepEqual(review.creationPlan.sprint.changedRows,[1,2]);
  const edit=await s.send('edit',{planId:review.creationPlan.revision,
    planEdit:{index:0,params:{track:{...candidate,beat:41}}}});
  assert.equal(edit.creationPlan.sprint,undefined);
  assert.deepEqual(game.config.sprint,track);
  assert.deepEqual(s.writes,[]);
});

test('a replay request selects the measured track tool without requiring a genre keyword',async t=>{
  const s=studio(t);
  const game=s.games.get('one');
  Object.assign(game,{genre:'racing',config:structuredClone(getTemplate('racing').config)});
  const measured=await s.agent.runEditorTool('compare_feel',{
    gameId:'one',seed:42,recording:{updatedAt:game.updatedAt,tape:[1,...Array(129).fill(0)]},
  },'s');
  let catalog,feedback;
  s.agent.provider.apiKey='stub';
  s.agent.provider.planTurn=async (messages,tools)=>{
    const response=messages.find(m=>m.role==='tool');
    if (!response) {
      catalog=tools.map(t=>t.name);
      return {fullText:'',calls:[{id:'drive',name:'design_sprint',args:{fromReplay:true}}]};
    }
    feedback=JSON.parse(response.content);
    return {fullText:'Test drive available.',calls:[]};
  };
  const draft=await s.send('Could you use my replay to avoid that first collision?',target);
  assert.ok(catalog.includes('design_sprint'));
  assert.deepEqual(feedback.sprint.trials,measured.sprint.trials);
  assert.equal(feedback.sprint.candidates,24);
  assert.deepEqual(draft.creationPlan.steps[0].action.params.track,measured.sprint.track);
  assert.deepEqual(s.writes,[]);
});

test('a new board and companion share the same preview and saved game after an edit',async t=>{
  const s=studio(t);
  const {creationPlan:plan}=await s.send('创建潮门灵蛇，种子 4399，然后添加一个橙色动态伙伴',target);
  assert.deepEqual(plan.steps.map(s=>s.action.name),['design_board','animate_companion','play_test']);
  const board={...plan.steps[0].action.params.board,skin:'dusk',gateY:9};
  const edit=await s.send('更新',{planId:plan.revision,planEdit:{index:0,params:{board}}});
  const planId=edit.creationPlan.revision;
  const draft=await s.service.rehearse({sessionId:'s',planId});
  assert.deepEqual(draft.game.config.board,board);
  assert.equal(draft.game.config.companion.palette,'ember');
  assert.equal(draft.boardProof.runs.length,2);
  assert.deepEqual(s.writes,[]);
  const final=await s.send('执行计划',{planId});
  assert.equal(final.creationPlan.status,'completed');
  assert.deepEqual(s.writes,['create','game_2']);
  assert.deepEqual(s.games.get('game_2').config,draft.game.config);
});

test('measured breakout results survive a restart, then fork the original only after review',async t=>{
  const s=studio(t,true);
  const game=s.games.get('one');
  Object.assign(game,{genre:'breakout',config:structuredClone(getTemplate('breakout').config)});
  const source=structuredClone(game);
  const record=()=>s.agent.runEditorTool('compare_feel',{gameId:'one',seed:1379,
    recording:{updatedAt:game.updatedAt,tape:[4,...Array(110).fill(1)]}},'s');
  const old=await record(),latest=await record();
  s.agent.memory.save();
  const {send,agent,service}=s.restart();
  const review=replayId=>send('Evolve board from replays',{...target,planEdit:{replayId}});
  assert.match((await review(old.replayId)).reply,/录制已更新/);
  const {creationPlan}=await review(latest.replayId);
  assert.deepEqual(creationPlan.boardStudy.trials,latest.boardStudy.trials);
  assert.equal(agent.memory.getReplay('s','one',game.updatedAt).boardStudy.trials[0].after.saved,true);
  const board={...creationPlan.steps[0].action.params.board,skin:'jade'};
  const edit=await send('更新',{planId:creationPlan.revision,planEdit:{index:0,params:{board}}});
  assert.equal(edit.creationPlan.boardStudy,undefined);
  const planId=edit.creationPlan.revision;
  const draft=await service.rehearse({sessionId:'s',planId});
  assert.deepEqual(draft.game.config.board,board);
  assert.deepEqual(s.writes,[]);
  const final=await send('执行计划',{planId});
  assert.equal(final.currentGameId,'game_2');
  assert.deepEqual(s.games.get('one'),source);
  assert.deepEqual(s.games.get('game_2').config,draft.game.config);
});

test('a proposed board is tested in the native review loop before further actions are admitted',async t=>{
  const s=studio(t);
  s.agent.provider.apiKey='stub';
  let feedback,catalog;
  s.agent.provider.planTurn=async(messages,tools)=>{
    const report=messages.find(m=>m.role==='tool');
    if(!report) {
      catalog=tools.map(t=>t.name);
      return {fullText:'',calls:[
        {id:'board',name:'design_board',args:{fresh:true,genre:'breakout',seed:4399}},
        {id:'tweak',name:'tweak_params',args:{speed:7}},
      ]};
    }
    assert.deepEqual(tools,[]);
    feedback=JSON.parse(report.content);
    return {fullText:'Ready for a trial.',calls:[]};
  };
  const result=await s.send('Build a breakout game with glowing cores and relays',target);
  assert.ok(catalog.includes('design_board'));
  assert.equal(feedback.boardDraft.runs.length,2);
  assert.equal(feedback.boardDraft.runs[0].events,undefined);
  assert.deepEqual(result.toolTrace,[{tool:'design_board',ok:true}]);
  assert.equal(result.creationPlan.steps[0].action.params.board.kind,'breakout');
  assert.deepEqual(s.writes,[]);
});

for (const [genre,seed,tape,pace] of [
  ['snake',42,Array(90).fill(8),'longer'],
  ['breakout',1379,[4,...Array(110).fill(1)],'shorter'],
  ['racing',42,[1,...Array(129).fill(0)],'longer'],
]) test(genre+' keeps the chosen replay pace through restart, rehearsal and approval',async t=>{
  const s=studio(t,true);
  const game=s.games.get('one');
  Object.assign(game,{genre,config:structuredClone(getTemplate(genre).config)});
  const original=structuredClone(game);
  const result=await s.agent.runEditorTool('compare_feel',{
    gameId:game.id,seed,recording:{updatedAt:game.updatedAt,tape},
  },'s');
  const race=genre==='racing', study=race?result.sprint:result.boardStudy;
  assert.deepEqual(study.alternatives.map(v=>v.pace),['shorter','longer']);
  const [short,long]=study.alternatives;
  assert.ok(study.meanFrames-short.meanFrames>=30 && long.meanFrames-study.meanFrames>=30);
  const choice=study.alternatives.find(v=>v.pace===pace);
  const key=race?'sprint':'board';
  const layout=race?choice.track:choice.board;
  assert.notDeepEqual(layout,race?study.track:study.board);
  s.agent.memory.save();
  const {send,service}=s.restart();
  const draft=await send(race?'从实玩生成赛道':'从实玩生成关卡',{
    ...target,planEdit:{replayId:result.replayId,pace},
  });
  const plan=draft.creationPlan,planId=plan.revision;
  const evidence=plan.sprint || plan.boardStudy;
  assert.equal(evidence.pace,pace);
  assert.deepEqual(evidence.trials,choice.trials);
  const preview=await service.rehearse({sessionId:'s',planId});
  assert.deepEqual(preview.game.config[key],layout);
  const runs=(preview.sprintProof || preview.boardProof).runs;
  assert.equal(runs.reduce((sum,r)=>sum+r.frames,0)/runs.length,choice.meanFrames);
  assert.deepEqual(s.writes,[]);
  const saved=await send('执行计划',{planId});
  assert.deepEqual(s.games.get(saved.currentGameId).config[key],layout);
  assert.deepEqual(s.games.get('one'),original);
  assert.deepEqual(s.writes,['create']);
});

test('the model receives only available pacing summaries and can request the shorter replay',async t=>{
  const s=studio(t);
  const game=s.games.get('one');
  Object.assign(game,{genre:'snake',config:structuredClone(getTemplate('snake').config)});
  const result=await s.agent.runEditorTool('compare_feel',{
    gameId:'one',seed:42,recording:{updatedAt:game.updatedAt,tape:Array(90).fill(8)},
  },'s');
  const chosen=result.boardStudy.alternatives.find(v=>v.pace==='shorter');
  let brief,feedback;
  s.agent.provider.apiKey='stub';
  s.agent.provider.planTurn=async messages=>{
    const data=messages.find(m=>m.role==='tool');
    if (!data) {
      brief=messages[0].content;
      return {fullText:'',calls:[{id:'pace',name:'design_board',args:{fromReplay:true,pace:'shorter'}}]};
    }
    feedback=JSON.parse(data.content).boardDraft;
    return {fullText:'Review the shorter route.',calls:[]};
  };
  const draft=await s.send('Please try the shorter variant of my last replay.',target);
  assert.match(brief,/"pace":"shorter"/);
  assert.equal(feedback.meanFrames,chosen.meanFrames);
  assert.equal(feedback.pace,'shorter');
  assert.deepEqual(draft.creationPlan.steps[0].action.params.board,chosen.board);
  assert.deepEqual(s.writes,[]);
});

for (const [genre,tape,prompt] of [
  ['snake',Array(90).fill(8),'从实玩生成较短关卡'],
  ['racing',[1,...Array(129).fill(0)],'Build a shorter track from replays'],
]) test(genre+' local pace requests use the latest study and never silently substitute a layout',async t=>{
  const {games,agent,send,writes}=studio(t);
  const game=games.get('one');
  Object.assign(game,{genre,config:structuredClone(getTemplate(genre).config)});
  const report=await agent.runEditorTool('compare_feel',{
    gameId:'one',seed:42,recording:{updatedAt:game.updatedAt,tape},
  },'s');
  const study=report.boardStudy || report.sprint;
  const {alternatives,...single}=study;
  const race=genre==='racing';
  const remember=(id,data)=>agent.memory.rememberReplay('s','one',game.updatedAt,null,[],id,
    race?data:null,race?null:data);
  remember('old',single);
  const unavailable=await send(prompt,target);
  assert.match(unavailable.reply,/没有该节奏/);
  assert.ok(!unavailable.creationPlan);
  remember('new',study);
  const draft=await send(prompt,target);
  const chosen=alternatives.find(v=>v.pace==='shorter');
  const key=race?'track':'board';
  assert.deepEqual(draft.creationPlan.steps[0].action.params[key],chosen[key]);
  assert.deepEqual(writes,[]);
});

async function landingSession(t) {
  const s=studio(t,true),game=s.games.get('one');
  Object.assign(game,{genre:'platformer',config:structuredClone(getTemplate('platformer').config)});
  const tape=Array.from({length:192},(_,i)=>i===50 || i===112 ? 6:2);
  const record=()=>s.agent.runEditorTool('compare_feel',{
    gameId:'one',seed:42,recording:{updatedAt:game.updatedAt,tape},
  },'s');
  return {...s,game,record,report:await record()};
}

test('a recorded landing stays scoped to its island across restart, preview, and approval',async t=>{
  const s=await landingSession(t);
  const {landings,replayId}=s.report;
  const original=structuredClone(s.game);
  assert.equal(landings.length,4);
  assert.equal(landings[0].platform,2);
  assert.equal(landings[0].trials[0].frame,152);
  assert.equal(landings[0].trials[0].after.falls,0);
  s.agent.memory.save();
  const {send,service}=s.restart();
  const draft=await send('从实玩修复落点',{...target,planEdit:{replayId,landing:3}});
  assert.ok(draft.creationPlan,draft.reply);
  const planId=draft.creationPlan.revision;
  assert.deepEqual(draft.creationPlan.landing,landings[3]);
  const preview=await service.rehearse({sessionId:'s',planId});
  assert.ok(preview.ok,preview.error);
  assert.equal(preview.landingProof.stages.length,3);
  const expected=structuredClone(original.config);
  expected.platform.landings={2:{extend:72,checkpoint:true}};
  assert.deepEqual(preview.game.config,expected);
  assert.deepEqual(s.writes,[]);
  const result=await send('执行计划',{planId});
  assert.equal(result.creationPlan.status,'completed',result.reply);
  assert.deepEqual(s.games.get(result.currentGameId).config,expected);
  assert.deepEqual(s.games.get('one'),original);
  assert.deepEqual(s.writes,['create']);
});

test('only a recorded target can be selected and a stale landing cannot be refreshed onto another layout',async t=>{
  const s=await landingSession(t);
  await s.record();
  const stale=await s.send('从实玩修复落点',{...target,planEdit:{replayId:s.report.replayId,landing:0}});
  assert.match(stale.reply,/录制已更新/);
  const other=await s.send('Repair landing 1',target);
  assert.match(other.reply,/没有匹配/);
  const draft=await s.send('保留第一跳，只修复第二个落点',target);
  assert.equal(draft.creationPlan.landing.added,58);
  const changed=await s.send('更新',{planId:draft.creationPlan.revision,planEdit:{index:0,params:{platform:1,extend:70,checkpoint:true}}});
  assert.match(changed.reply,/已锁定/);
  await s.db.update('one',{name:'new version'});
  const refresh=await s.send('更新计划版本',{planId:draft.creationPlan.revision});
  assert.equal(refresh.creationPlan.status,'stale');
  assert.deepEqual(s.writes,['one']);
});

test('the model can request a verified island but must wait for approval',async t=>{
  const s=await landingSession(t);
  let brief,observation;
  s.agent.provider.apiKey='stub';
  s.agent.provider.planTurn=async messages=>{
    const data=messages.find(m=>m.role==='tool');
    if(!data) {
      brief=messages[0].content;
      return {fullText:'',calls:[{id:'ledge',name:'design_landing',args:{platform:2}}]};
    }
    observation=JSON.parse(data.content).landing;
    return {fullText:'Review the landing.',calls:[]};
  };
  const result=await s.send('Keep the first jump and repair the second landing from my replay.',target);
  assert.ok(brief.includes('Verified design_landing options'));
  assert.equal(observation.rescued,1);
  assert.equal(result.creationPlan.landing.added,58);
  assert.equal(result.creationPlan.landing.addFlag,false);
  assert.deepEqual(s.writes,[]);
});

test('a second-stage lift rehearsal survives restart and saves only its timing',async t=>{
  const s=studio(t,true),game=s.games.get('one');
  Object.assign(game,{genre:'platformer',config:structuredClone(getTemplate('platformer').config)});
  const original=structuredClone(game);
  const tape=Array.from({length:132},(_,i)=>i===53?6:2);
  const result=await s.agent.runEditorTool('compare_feel',{
    gameId:'one',seed:42,recording:{updatedAt:game.updatedAt,tape,practice:{stage:2}},
  },'s');
  assert.ok(result.ok,result.error);
  const landing=result.landings.findIndex(o=>o.mechanic==='lift');
  assert.ok(landing>=0);
  s.agent.memory.save();
  const {send,service}=s.restart();
  const draft=await send('从实玩修复落点',{...target,planEdit:{replayId:result.replayId,landing}});
  assert.ok(draft.creationPlan,draft.reply);
  const planId=draft.creationPlan.revision;
  const preview=await service.rehearse({sessionId:'s',planId});
  assert.ok(preview.ok,preview.error);
  assert.equal(preview.landingProof.stages.length,3);
  const expected=structuredClone(original.config);
  expected.platform.landings={'2.1':{extend:0,checkpoint:false,lift:-12}};
  assert.deepEqual(preview.game.config,expected);
  assert.deepEqual(s.writes,[]);
  const saved=await send('执行计划',{planId});
  assert.deepEqual(s.games.get(saved.currentGameId).config,expected);
  assert.deepEqual(s.games.get('one'),original);
});

test('the agent combines three recorded repairs with one rule and creates exactly one game after restart',async t=>{
  const s=studio(t,true),game=s.games.get('one');
  Object.assign(game,{genre:'platformer',config:structuredClone(getTemplate('platformer').config)});
  game.meta={story:{chapter:2}};
  game.assets=[{id:'flag',name:'Sunrise'}];
  game.shareCode='shared';
  const original=structuredClone(game);
  const tape=(n,taps,off=n,on=n)=>Array.from({length:n},(_,i)=>
    (i>=off && i<on ? 0 : 2)+(taps.includes(i)?4:0));
  const previous=[
    {seed:42,practice:{stage:2},tape:tape(132,[53])},
    {seed:43,practice:{stage:3},tape:tape(234,[63,155,184],110,143)},
  ];
  const recording={updatedAt:game.updatedAt,previous,tape:tape(455,[50,76,124,150,209,235,286,312],359,361)};
  const result=await s.agent.runEditorTool('compare_feel',{gameId:'one',seed:44,recording},'s');
  assert.ok(result.ok,result.error);
  assert.equal(result.combination.saved,3);
  assert.deepEqual(result.combination.branch.trials.map(t=>t.falls),[[1,0,0],[1,0,0],[1,0,0]]);
  s.agent.memory.save();
  const {send,service}=s.restart();
  const draft=await send('合并实玩改动',target);
  assert.ok(draft.creationPlan,draft.reply);
  const {revision:planId,branch,steps}=draft.creationPlan;
  assert.deepEqual(steps.map(s=>s.action.name),['design_landing','play_test']);
  assert.equal(branch.repairs.length,3);
  assert.equal(JSON.stringify(branch).includes('"tape"'),false);
  const preview=await service.rehearse({sessionId:'s',planId});
  assert.ok(preview.ok,preview.error);
  const {landings}=preview.game.config.platform;
  assert.equal(landings['2.1'].lift,-12);
  assert.equal(landings['3.1'].crumble,56);
  assert.equal(landings[4].spring,126);
  assert.equal(preview.landingProof.stages.length,3);
  assert.deepEqual(preview.game.config.resonance,branch.rule);
  assert.deepEqual(s.writes,[]);
  const saved=await send('执行计划',{planId});
  assert.equal(saved.creationPlan.status,'completed',saved.reply);
  const copy=s.games.get(saved.currentGameId);
  assert.deepEqual(copy.config,preview.game.config);
  assert.deepEqual(copy.assets,original.assets);
  assert.deepEqual(copy.meta.story,original.meta.story);
  assert.equal(copy.shareCode,undefined);
  assert.deepEqual(s.games.get('one'),original);
  assert.deepEqual(s.writes,['create']);
});

test('the reviewed boss rule is isolated from its wave and preserves the campaign default',async t=>{
  const {agent,games,writes,send,service}=studio(t);
  const game=games.get('one');
  const fallback={chain:['kill'],span:3,gift:'bonus',returnGift:'repair',color:'jade',
    motion:'wave',cue:'onButton',actorDelay:7,returnChain:['kill','kill']};
  game.config.resonance=fallback;
  const tape=Array(580).fill(0);
  tape[0]=16;
  const recording={updatedAt:game.updatedAt,tape,practice:{stage:2,kit:[0],boss:true}};
  const record=extra=>agent.runEditorTool('compare_feel',{gameId:'one',seed:42,recording:{...recording,...extra}},'s');
  const result=await record({});
  const {rule}=result.branches[0];
  assert.equal(rule.scope,'2.boss');
  assert.equal(rule.gift,'passage');
  const wrong=await record({rule:{...rule,scope:'2.wave'},replayId:result.replayId});
  assert.equal(wrong.ok,false);
  const custom={...rule,fxDelay:7,cameraDelay:8};
  const verified=await record({rule:custom,replayId:result.replayId});
  assert.ok(verified.ok,verified.error);
  const draft=await send('从实玩生成分支',{...target,planEdit:{option:1,replayId:verified.replayId}});
  assert.ok(draft.creationPlan,draft.reply);
  const planId=draft.creationPlan.revision;
  const preview=await service.rehearse({sessionId:'s',planId});
  assert.ok(preview.ok,preview.error);
  assert.deepEqual(preview.game.config.stageRules,{'2.boss':custom});
  assert.deepEqual(preview.game.config.resonance,fallback);
  assert.equal(preview.before.config.stageRules,undefined);
  assert.deepEqual(writes,[]);
  const saved=await send('执行计划',{planId});
  assert.deepEqual(games.get(saved.currentGameId).config,preview.game.config);
  assert.equal(game.config.stageRules,undefined);
  assert.deepEqual(writes,['create']);
});

test('director keeps authored rules, changes a single boss, resumes the selection and saves one campaign',async t=>{
  const s=studio(t,true);
  const source=s.games.get('one');
  const rule={chain:['pulse'],span:2,gift:'guard',returnGift:'charge',motion:'wave',color:'ice',cue:'onPickup'};
  Object.assign(source.config,{resonance:rule,stageRules:{'1':{...rule,scope:'1'}}});
  const original=structuredClone(source);
  const start=await s.send('Campaign director',target);
  assert.ok(start.creationPlan,start.reply);
  const {campaign,steps,revision}=start.creationPlan;
  assert.deepEqual(campaign.preserved,['1.wave','1.boss']);
  assert.equal(campaign.recorded,false);
  assert.deepEqual(steps.map(s=>s.action.name),['direct_campaign','play_test']);
  assert.deepEqual(campaign.scenes.map(s=>s.scope),['2.wave','2.boss','3.wave','3.boss']);
  const choices=[0,1,0,0];
  const effects=[{},{cameraDelay:10,fxDelay:14,cueDelay:17,color:'jade'},{},{}];
  const edited=await s.send('更新战役计划',{...target,planId:revision,planEdit:{choices,effects}});
  assert.notEqual(edited.creationPlan.revision,revision);
  s.agent.memory.save();
  const {send,service}=s.restart();
  const planId=edited.creationPlan.revision;
  const preview=await service.rehearse({sessionId:'s',planId});
  assert.ok(preview.ok,preview.error);
  assert.equal(preview.game.id,undefined);
  assert.deepEqual(preview.game.config.resonance,rule);
  assert.deepEqual(preview.game.config.stageRules['1'],source.config.stageRules['1']);
  campaign.scenes.forEach(({scope,choices:options},i)=>{
    assert.deepEqual(preview.game.config.stageRules[scope],{...options[choices[i]].rule,...effects[i]});
  });
  assert.deepEqual(s.writes,[]);
  const saved=await send('执行计划',{planId});
  assert.equal(saved.creationPlan.status,'completed',saved.reply);
  assert.deepEqual(s.games.get(saved.currentGameId).config,preview.game.config);
  assert.deepEqual(source,original);
  assert.deepEqual(s.writes,['create']);
});

test('the director combines scene-local recorded rules and recovered landings in the same three-stage route',async t=>{
  const s=studio(t,true),game=s.games.get('one');
  Object.assign(game,{genre:'platformer',config:structuredClone(getTemplate('platformer').config)});
  const tape=(n,taps,off=n,on=n)=>Array.from({length:n},(_,i)=>
    (i>=off && i<on ? 0 : 2)+(taps.includes(i)?4:0));
  const previous=[
    {seed:42,practice:{stage:2},tape:tape(132,[53])},
    {seed:43,practice:{stage:3},tape:tape(234,[63,155,184],110,143)},
  ];
  const recording={updatedAt:game.updatedAt,previous,tape:tape(455,[50,76,124,150,209,235,286,312],359,361)};
  const result=await s.agent.runEditorTool('compare_feel',{gameId:'one',seed:44,recording},'s');
  assert.ok(result.campaign,result.error);
  assert.ok(result.campaign.recorded);
  assert.equal(result.campaign.repairs?.length,3);
  s.agent.memory.save();
  const {send,service}=s.restart();
  const plan=await send('从实玩编排战役',{...target,planEdit:{replayId:result.replayId}});
  assert.ok(plan.creationPlan,plan.reply);
  const {revision:planId,campaign}=plan.creationPlan;
  assert.equal(JSON.stringify(campaign).includes('"tape"'),false);
  assert.equal(campaign.scenes.length,3);
  for(const scene of campaign.scenes) for(const row of scene.choices) {
    assert.deepEqual(row.runs[row.highlight].falls,[1,0,0]);
    assert.equal(row.runs[row.highlight].pilot,undefined);
    assert.ok(row.runs[row.highlight].first && row.runs[row.highlight].returnFirst);
  }
  const preview=await service.rehearse({sessionId:'s',planId});
  assert.ok(preview.ok,preview.error);
  const {stageRules,platform}=preview.game.config;
  assert.equal(platform.landings['2.1'].lift,-12);
  assert.equal(platform.landings['3.1'].crumble,56);
  assert.equal(platform.landings[4].spring,126);
  assert.deepEqual(Object.keys(stageRules),['1','2','3']);
  assert.deepEqual(s.writes,[]);
  const saved=await send('执行计划',{planId});
  assert.equal(saved.creationPlan.status,'completed',saved.reply);
  assert.deepEqual(s.games.get(saved.currentGameId).config,preview.game.config);
  assert.deepEqual(s.writes,['create']);
});

test('a campaign study is tied to the original revision, even after refresh',async t=>{
  const {send,db,games,writes}=studio(t);
  Object.assign(games.get('one'),{genre:'adventure',config:getTemplate('adventure').config});
  const plan=await send('战役导演',target);
  assert.equal(plan.creationPlan.campaign.scenes.length,4);
  await db.update('one',{name:'New map'});
  for(const message of ['执行计划','更新计划版本','执行计划']) {
    assert.equal((await send(message,target)).creationPlan.status,'stale');
  }
  assert.deepEqual(writes,['one']);
});

test('online campaign requests review the unchanged source without speculative edits',async t=>{
  const s=studio(t);
  s.agent.provider.apiKey='stub';
  let calls=0;
  s.agent.provider.planTurn=async (messages,tools)=>{
    if(++calls===1) return {fullText:'',calls:[
      {id:'before',name:'tweak_params',args:{speed:7}},
      {id:'direct',name:'direct_campaign',args:{seed:42}},
      {id:'after',name:'forge_resonance',args:{chain:['kill']}},
    ]};
    assert.deepEqual(tools,[]);
    const report=JSON.parse(messages.at(-1).content);
    assert.ok(report.campaign.every(row=>!row.recorded && row.matched && row.total===3));
    return {fullText:'Review each scene.',calls:[]};
  };
  const result=await s.send('Study all scenes in the current campaign',target);
  assert.equal(result.creationPlan.campaign.scenes.length,6);
  assert.deepEqual(result.toolTrace,[{tool:'direct_campaign',ok:true}]);
  assert.deepEqual(s.writes,[]);
});
