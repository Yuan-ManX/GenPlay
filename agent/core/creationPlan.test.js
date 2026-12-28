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
