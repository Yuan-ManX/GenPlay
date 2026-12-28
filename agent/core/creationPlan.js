import { projectPlan } from './planRehearsal.js';
import { canRehearse } from '../../shared/design.js';
import { creationRule, rulePatch, ruleProblem } from '../../shared/campaignDesign.js';
import { randomUUID } from 'node:crypto';
import { toolLabel } from '../../shared/genplay.js';
import { MODIFYING_TOOLS } from './undoManager.js';
import { fieldError } from './actionContract.js';
import { weaveDesign } from '../tools/weaveWorld.js';
import { compileDesign, designAction, draftDesign } from './designPlanner.js';
import { createGenPlayTurn } from './genplayRuntime.js';

// A resumable step has a single target. Never replay publication, deletion,
// community actions or a second creation as a side effect of "continue".
const creates = new Set(['create_game','weave_world','generate_game_template']);
const supported = new Set([...creates, 'forge_resonance','tweak_params','edit_config_field','apply_style_theme',
  'play_test','run_game','debug_game','lint_scripts','audit_accessibility','analyze_fun_factor',
  'describe_game','build_playable','compose_music','configure_physics','generate_tutorial',
  'apply_scenario','balance_game','configure_presentation','compare_feel']);
const commands = new Map([
  ['按实玩优化开局','recordedOpening'],['optimize from replays','recordedOpening'],
  ['リプレイで序盤を調整','recordedOpening'],['리플레이로 초반 최적화','recordedOpening'],
  ['optimizar con repeticiones','recordedOpening'],
  ['优化开局','opening'],['开局调优','opening'],['optimize opening','opening'],
  ['序盤を調整','opening'],['초반 최적화','opening'],['optimizar inicio','opening'],
  ['run plan','run'],['continue plan','run'],['next step','next'],['cancel plan','cancel'],['show plan','show'],
  ['查看计划','show'],['计划进度','show'],['查看创作计划','show'],
  ['执行计划','run'],['按计划执行','run'],['继续计划','run'],['继续执行计划','run'],
  ['执行下一步','next'],['只做下一步','next'],['取消计划','cancel'],['更新计划版本','refresh'],
]);
const previewPrefix = /^(?:请|帮我)?(?:plan first\b|plan(?=[:：])|先に計画|먼저 계획|planificar\b|先规划|只规划|先列计划|只列计划|创作计划|制定计划|预览计划|计划(?=[：:]))[，,：:\s]*/i;
const separators = /(?:然后|接着|最后|之后|再(?=把|将|用|调|设置|应用|自动|试玩|运行|检查|导出|给|为|生成|添加|修改)|→|->|[；;\n]|\bthen\b)(?:[，,\s]*)/i;

function splitSteps(text) {
  const parts=[];
  for(const part of text.split(separators)) {
    const next=part.trim().replace(/[，,。]+$/,'').replace(/^(?:先|第一步[：:]?)\s*/,'');
    if(!next) continue;
    const last=parts.at(-1);
    // A connector inside an action chain is not a new studio command.
    if(last && /^(?:再|并|随后)?(?:收集|拾取|获得|奖励|触发|击破|击毁|擦弹|脉冲|补给|起跳|跳跃|宝石|踩怪|旗点|冲刺|水晶|击晕|(?:collect|pick up|grab|earn|gain|get|kill|graze|pulse|supply|jump|gem|stomp|flag|dash|crystal|stun)\b)/i.test(next)
      && rulePatch(last).chain) parts[parts.length-1]+=' → '+next;
    else parts.push(next);
  }
  return parts;
}

function parseStep(agent, text, index) {
  const {name,args} = agent.planner.detectIntent(text,[]);
  const params = {...args};
  delete params.gameId;
  const create = creates.has(name);
  let problem;
  if (!supported.has(name) || !agent.tools.has(name) || /[?？]|如果|不要|暂不|别改|先别|是否|能否|怎么|如何|发布|删除|分享|上线|game#|#[-\w]+|\b(?:publish|delete|share|don't)\b/i.test(text)) {
    problem = '请改成明确的单项创作操作。发布、删除和分享需单独下达指令。';
  } else if ((create || name==='forge_resonance') && index !== 0) problem = '新建作品只能作为第一步。';
  else if (name === 'tweak_params' && !Object.keys(params).length) problem = '请写明调整对象和数值。';
  else if (name === 'edit_config_field' && !params.path) problem = '请写明配置字段。';
  else if (name === 'apply_style_theme' && !params.theme) problem = '请指定主题，例如深海或像素。';
  else if (name === 'compare_feel' && params.mode) problem = '录制与回顾实玩请在工作室中单独操作。';
  else if (create && name === 'create_game' && !params.genre && !params.name) problem = '请给出游戏名或玩法类型。';
  else problem = fieldError(agent.tools.get(name).parameters,create ? params : {...params,gameId:'selected'});
  if (!problem && name==='create_game') {
    const rule=creationRule(params.genre,params.description);
    if (rule) {
      params.resonance=rule;
      problem=ruleProblem(params.genre,rule);
    }
  }
  return {name,params,create,problem};
}

function makeStep(agent,text,i) {
  const {name,params,problem} = parseStep(agent,text,i);
  if (!problem && name==='play_test' && Number.isSafeInteger(params.seed) && params.seed<=0xffffffff) {
    return {text:toolLabel(name),status:'pending',action:{name,params:{duration:10,...params}}};
  }
  if (!problem && name==='create_game' && params.resonance) {
    return {text:toolLabel(name),status:'pending',action:{name,params}};
  }
  return { text, label:problem ? '需要调整' : toolLabel(name),
    status:problem ? 'blocked' : 'pending', ...(problem ? {detail:problem} : {}) };
}

function resolveStep(agent,step,index) {
  return step.action ? designAction(agent,step.action,index) : parseStep(agent,step.text,index);
}

// Merge only for compatibility checks. Actual execution retains repeated
// tuning operations, including their original order and intermediate values.
function proposalFor(steps) {
  const design={};
  for (const {action:{name,params}} of steps) {
    design[name]=name==='tweak_params' ? {...design[name],...params} : params;
  }
  return design;
}

async function previewDesign(agent,request,parts,first,focusGameId,previousTrial) {
  // A recommendation belongs to the latest check on this exact work.
  // Only the tested sequence and timing are copied, never the game's state.
  if (parts.length===1 && /^(?:试跑建议|tested change)$/i.test(parts[0])) {
    const checks=agent.memory.get(request.sessionId).flatMap(m=>m.meta?.checks || []);
    const check=checks.findLast(item=>item.id===focusGameId);
    const trial=check?.resonance;
    const game=focusGameId && await agent.gameService.getById(focusGameId);
    if (!game || !trial?.alternative || trial.genre!==game.genre || trial.sourceVersion!==(game.updatedAt ?? null)) {
      return {error:'当前版本没有可用的试跑建议。请选中作品并重新自动试玩。'};
    }
    const {chain,span}=trial.alternative;
    return {...compileDesign(agent,{forge_resonance:{chain,span},
      play_test:{duration:check.duration,seed:check.seed}},game),game};
  }
  const theme = parts.length===2 ? parseStep(agent,parts[1],1) : null;
  // Explicit sequences keep their order and exact wording.
  if (parts.length>1 && !(first.name==='create_game' && theme?.name==='apply_style_theme' && !theme.problem)) {
    const actions=parts.map((text,i)=>parseStep(agent,text,i));
    if (actions.at(-1).name!=='play_test' || actions.some((a,i)=>a.problem ||
        (i<actions.length-1 && !['create_game','apply_style_theme','tweak_params'].includes(a.name)))) return {};
    const game=!first.create && focusGameId ? await agent.gameService?.getById(focusGameId) : null;
    const steps=[];
    for (const {name,params} of actions) {
      const action={name,params:name==='play_test' ? {duration:10,seed:42,...params} : params};
      if (designAction(agent,action,steps.length).problem) return {};
      steps.push({text:toolLabel(name),status:'pending',action});
    }
    const {error}=compileDesign(agent,proposalFor(steps),game);
    return error ? {} : {steps,game};
  }
  const brief = parts.join('，');
  if (/发布|删除|分享|上线|game#|\b(?:publish|delete|share)\b/i.test(brief)) return {};
  if (!['create_game','weave_world','forge_resonance','tweak_params','apply_style_theme','compose_music','chat'].includes(first.name) && !first.problem) return {};
  const fork = first.name==='forge_resonance';
  const requireCreation = first.create || (!fork && /^(?:create|make|build|design)\b/i.test(brief));
  const game = !requireCreation && focusGameId ? await agent.gameService?.getById(focusGameId) : null;
  if (!requireCreation && focusGameId && !game) return {};
  let fallback = false;
  if (agent.provider.enabled) {
    try {
      const steps = await draftDesign(agent,{brief,game,previousTrial,signal:request.signal,
        genre:first.name==='create_game' ? first.params.genre : undefined,
        theme:theme?.params,fork,world:first.name==='weave_world'});
      if (steps) return {steps,game,online:true};
    } catch {
      // A transport failure leaves the creator with an unexecuted local preview.
    }
    fallback = true;
  }
  if (fork && game && !first.problem) {
    const {steps,error}=compileDesign(agent,{forge_resonance:rulePatch(brief)},game,previousTrial);
    return {steps:steps || [{text:brief,status:'blocked',detail:error}],game,fallback};
  }
  if (game && !first.problem && ['tweak_params','apply_style_theme'].includes(first.name)) {
    const {steps} = compileDesign(agent,{[first.name]:first.params},game,previousTrial);
    return {steps,game,fallback};
  }
  if (!first.problem && first.name==='weave_world' && !theme) {
    const params = weaveDesign(first.params);
    const {steps,error} = compileDesign(agent,{weave_world:params});
    if (!steps) return {fallback,steps:[
      {text:toolLabel('weave_world'),status:'blocked',detail:error,action:{name:'weave_world',params}},
      {text:toolLabel('play_test'),status:'pending',action:{name:'play_test',params:{duration:5,seed:42}}},
    ]};
    return {steps,fallback};
  }
  const args = first.name==='create_game' ? first.params :
    first.name==='chat' && (requireCreation || !focusGameId) ? agent.planner.extractArgs('create_game',parts[0],[]) : null;
  if (args?.genre && (!first.problem || first.name==='chat') && !/[?？]|不要|别改|don't/i.test(brief)) {
    const {steps} = compileDesign(agent,{create_game:args,...(theme && {apply_style_theme:theme.params})});
    if (steps) return {steps,fallback};
  }
  return {fallback};
}

function bind(plan,game) {
  plan.gameId = game.id;
  plan.gameName = game.name;
  plan.version = game.updatedAt ?? null;
}

function count(plan) { return plan.steps.filter(s=>s.status === 'done').length; }
function progress(plan) { return '创作计划 · 已完成 ' + count(plan) + '/' + plan.steps.length + ' 步。'; }
function snapshot(plan) {
  if (!plan) return null;
  const {version,...publicData} = plan;
  const copy=structuredClone(publicData);
  const fork=copy.steps[0];
  if (fork?.action?.name==='forge_resonance' && fork.status==='pending') fork.sourceVersion=version;
  return copy;
}

// The model and local commands can both offer an editable draft. A study
// never replaces unfinished work or gives a model permission to run a plan.
export async function proposeOpening(agent,{sessionId,emit,signal},result) {
  const {opening,gameId,sourceVersion}=result;
  if (signal?.aborted || !opening?.choice) return {};
  const active=agent.memory.getPlan(sessionId);
  if (active && !['completed','cancelled'].includes(active.status)) return {error:'请先试玩或取消当前计划。'};
  const game=await agent.gameService.getById(gameId);
  if (!game || (game.updatedAt ?? null)!==sourceVersion) return {error:'计划或作品已更新，请核对后再试玩。'};
  if (signal?.aborted) return {};
  const {steps,error}=compileDesign(agent,{tweak_params:{[opening.param]:opening.choice.value},
    play_test:{seed:opening.base.seed,duration:10}},game);
  if (error) return {error};
  const plan={id:randomUUID(),revision:randomUUID(),status:'ready',steps,opening};
  bind(plan,game);
  agent.planMemory.clear(sessionId);
  agent.memory.setPlan(sessionId,plan);
  const creationPlan=snapshot(plan);
  emit?.({type:'creation_plan',plan:creationPlan});
  return {creationPlan};
}

// Revalidate every step on resume. Only the server binds a plan to its target.
export async function runCreationPlan(agent, request) {
  const {sessionId,context,signal,emit,message} = request;
  const focusGameId = message.trim().match(/\s+game#([\w-]+)$/i)?.[1] || request.focusGameId;
  const text = message.trim().replace(/\s+game#[\w-]+$/i,'').trim();
  const explicit = previewPrefix.test(text);
  const edit = text.match(/^(?:把|将)?第\s*(\d+)\s*步(?:改为|改成|换成|[：:])\s*([\s\S]+)$/);
  const patch = request.planEdit;
  const named=commands.get(text.replace(/[。！!]$/,'').toLowerCase());
  const fromReplay=named==='recordedOpening' && typeof patch?.replayId==='string';
  const command=patch!==undefined && !fromReplay ? 'patch' : named || (edit && 'edit');
  const parts = splitSteps(text.replace(previewPrefix,''));
  if (!request.planId && !command && !explicit && (parts.length < 2 || /[?？]|能否|怎么|如何|如果|是否/.test(text))) return null;
  let plan = agent.memory.getPlan(sessionId);
  const turn = createGenPlayTurn(agent,{sessionId,context,emit,signal,focusGameId});
  let runtime = 'genplay-local';
  const finish = reply => agent.finishMessage({ ...turn.state,sessionId,message,turn,emit,signal,
    runtime,reply,intent:{name:'creation_plan',args:{}},creationPlan:snapshot(plan) });
  const checkpoint = (durable=false) => {
    plan.revision = randomUUID();
    if (agent.memory.setPlan(sessionId,plan,durable) === false) return false;
    emit?.({type:'creation_plan',plan:snapshot(plan)});
    return true;
  };
  if ((command==='patch' && !request.planId) || (request.planId && (!command || request.planId !== plan?.revision))) {
    return finish('旧计划已失效，请核对最新进度。');
  }
  if (command==='opening' || command==='recordedOpening') {
    if (plan && !['completed','cancelled'].includes(plan.status)) return finish('请先试玩或取消当前计划。');
    plan=null;
    if (!focusGameId) return finish('请先选中作品。');
    const result=await turn.call('study_opening',{gameId:focusGameId,requireReplay:command==='recordedOpening',
      seed:command==='recordedOpening' ? 42 : turn.previousTrial?.seed ?? 42});
    if (signal?.aborted) return finish('已停止。');
    if (fromReplay && result.ok && result.replayId!==patch.replayId) return finish('录制已更新，请重新查看回放。');
    const proposal=await proposeOpening(agent,request,result);
    return agent.finishMessage({...turn.state,sessionId,message,turn,emit,signal,runtime,
      reply:proposal.error || result.error || result.summary,intent:{name:'creation_plan',args:{}},
      creationPlan:proposal.creationPlan});
  }
  if (!command) {
    if (!parts.length || parts.length > 12 || parts.some(p=>p.length>500)) {
      return explicit ? finish('请列出 1 至 12 步，每步最多 500 字。') : null;
    }
    let steps = parts.map((p,i)=>makeStep(agent,p,i));
    if (!explicit && steps.some(s=>s.status==='blocked')) return null;
    const first = parseStep(agent,parts[0],0);
    if (!explicit && !first.create && !focusGameId) return null;
    if (plan && !['completed','cancelled'].includes(plan.status)) {
      return finish('当前计划还有未完成的步骤。可以继续计划，或先取消计划再安排新任务。');
    }
    const draft = explicit ? await previewDesign(agent,request,parts,first,focusGameId,turn.previousTrial) : {};
    if (signal?.aborted) return finish('已停止。');
    if (draft.error) return finish(draft.error);
    if (draft.online) runtime = 'genplay-online';
    if (draft.steps) steps = draft.steps;
    const startsNew = draft.steps ? resolveStep(agent,steps[0],0).create : first.create;
    const target = !startsNew && focusGameId;
    const game = target && (draft.game || await agent.gameService?.getById(target));
    if (target && !game) return finish('没有找到当前作品，请选中作品后重新规划。');
    plan = {id:randomUUID(),status:'ready',steps};
    if (game) bind(plan,game);
    agent.planMemory.clear(sessionId);
    checkpoint();
    if (explicit) {
      const blocked = steps.findIndex(s=>s.status==='blocked');
      const hint = blocked >= 0 ? '请先调整第 ' + (blocked+1) + ' 步。' : '可以修改步骤，也可以选择执行。';
      return finish((draft.fallback ? '在线规划未完成，已切换到本地预览。' : '') + '已排好 ' + steps.length + ' 步，尚未执行。' + hint);
    }
  } else {
    if (!plan) return finish('当前会话没有创作计划。试试「创作计划：创建一个射击游戏，然后自动试玩 5 秒」。');
    if (command === 'show' || ['completed','cancelled'].includes(plan.status)) {
      return finish(progress(plan) + (plan.status === 'cancelled' ? '其余步骤已取消。' : ''));
    }
    if (command === 'cancel') {
      plan.status = 'cancelled';
      checkpoint(true);
      return finish('已取消剩余步骤。已完成的修改保留。');
    }
    if (plan.steps.some(s=>s.status==='running')) return finish('上次运行中断，无法确认该步是否已写入。请核对作品，取消计划后重新安排剩余步骤。');
    if (command === 'patch') {
      if (patch?.opening) {
        if (plan.gameId && focusGameId && plan.gameId!==focusGameId) return finish('请切回计划作品。');
        // Recompute on the exact unmodified draft. Never trust measurements or
        // numeric parameters from an old preview.
        const {opening}=await projectPlan(agent,sessionId,request.planId,signal);
        if (signal?.aborted || !opening?.choice || opening.param!==patch.opening.param ||
            opening.choice.value!==patch.opening.value) return finish('计划或作品已更新，请核对后再试玩。');
        // Absolute tuning follows difficulty presets. Merge into the last
        // tuning step when possible so editing it won't silently be undone.
        const last=plan.steps.at(-2).action;
        const merge=last.name==='tweak_params';
        const params={...(merge && last.params),[opening.param]:opening.choice.value};
        const action={name:'tweak_params',params};
        const {problem}=designAction(agent,action,plan.steps.length-1);
        if (problem) return finish(problem);
        if (merge) last.params=params;
        else plan.steps.splice(-1,0,{text:toolLabel(action.name),status:'pending',action});
        plan.opening=opening;
        checkpoint();
        return finish('已将开局建议加入计划，尚未执行。');
      }
      const i = patch?.index;
      const step = Number.isInteger(i) && plan.steps[i];
      if (!step?.action || step.status==='done') return finish('只能调整待执行的设计参数。');
      const action = {...step.action,params:patch.params};
      const {problem} = designAction(agent,action,i);
      if (problem) return finish('请检查参数。' + problem);
      // Recheck dependent tuning if a genre or actor field changes.
      if (plan.steps.every(s=>s.action)) {
        const proposal = proposalFor(plan.steps.map((s,j)=>i===j ? {action} : s));
        const game = plan.gameId && await agent.gameService.getById(plan.gameId);
        const {error} = compileDesign(agent,proposal,game);
        if (error) return finish('新参数与计划不兼容，请检查玩法类型和调参数值。');
      }
      delete plan.opening;
      plan.steps[i] = {text:toolLabel(action.name),status:'pending',action};
      if (plan.status!=='stale') plan.status='ready';
      checkpoint();
      return finish('已更新第 ' + (i+1) + ' 步的参数，尚未执行。');
    }
    if (command === 'edit') {
      const i = Number(edit[1])-1;
      if (!plan.steps[i] || ['done','running'].includes(plan.steps[i].status)) return finish('只能调整未执行或失败的步骤。');
      if (edit[2].length>500 || splitSteps(edit[2]).length!==1) return finish('请用一句话描述一个步骤。');
      delete plan.opening;
      plan.steps[i] = makeStep(agent,edit[2],i);
      if (i===0 && creates.has(agent.planner.detectIntent(edit[2],[]).name)) {
        delete plan.gameId; delete plan.gameName; delete plan.version;
      }
      plan.status = 'ready';
      checkpoint();
      return finish('已更新第 ' + (i+1) + ' 步，尚未执行。');
    }
  }
  const next = plan.steps.findIndex(s=>s.status!=='done');
  if (next < 0) return finish(progress(plan));
  const first = resolveStep(agent,plan.steps[next],next);
  if (first.problem) return finish('第 ' + (next+1) + ' 步需要调整。' + first.problem);
  if (plan.gameId && focusGameId && focusGameId !== plan.gameId) {
    return finish('计划属于《' + plan.gameName + '》，请先切回该作品。');
  }
  if (!first.create || plan.gameId) {
    const target = plan.gameId || focusGameId;
    const game = target && await agent.gameService?.getById(target);
    if (!game) return finish('请选中要执行计划的作品。');
    if (command === 'refresh') {
      delete plan.opening;
      bind(plan,game);
      plan.status = 'ready';
      checkpoint();
      return finish('已核对《' + game.name + '》的最新版本。剩余步骤尚未执行。');
    }
    if (plan.gameId && (game.updatedAt ?? null) !== plan.version) {
      delete plan.opening;
      plan.status = 'stale';
      checkpoint();
      return finish('作品在计划外发生了修改。核对后可选择「更新计划版本」，再继续剩余步骤。');
    }
    bind(plan,game);
    turn.state.lastGameId = game.id;
  } else if (command === 'refresh') return finish('计划将新建作品，目前无需更新版本。');

  const reviewed=canRehearse(plan);
  const end = Math.min(plan.steps.length,next+(command==='next' ? 1 : agent.maxSteps));
  const batch = plan.steps.slice(next,end).map((step,i)=>resolveStep(agent,step,next+i));
  const bad = batch.findIndex(step=>step.problem);
  if (bad >= 0) return finish('第 ' + (next+bad+1) + ' 步需要调整。' + batch[bad].problem);
  emit?.({type:'plan',tools:batch.map(s=>s.name)});
  for (const [offset,action] of batch.entries()) {
    if (!turn.canRun()) break;
    const step = plan.steps[next+offset];
    const {name,params,create} = action;
    if (!create) {
      params.gameId = plan.gameId;
      if (name==='forge_resonance' && typeof plan.version==='string') params.sourceVersion=plan.version;
      context.planTarget = {id:plan.gameId,name:plan.gameName,version:plan.version};
    }
    plan.status = 'running';
    Object.assign(step,{status:'running',detail:''});
    if (!checkpoint(true)) {
      step.status = 'failed';
      step.detail = '未能保存进度，已暂停。请检查存储后再继续。';
      break;
    }
    let result;
    try {
      if (reviewed && name==='create_game') context.reviewedDesign=true;
      result = await turn.call(name,params);
    } finally {
      delete context.reviewedDesign;
      delete context.planTarget;
    }
    const status = result.ok ? 'done' : 'failed';
    step.status = status;
    step.detail = String(result.error || result.summary || '').slice(0,180);
    if (!result.ok) break;
    if (create && !result.game?.id && !result.gameId) {
      step.status = 'running';
      break;
    }
    // A read that overlaps another edit must never adopt that edit's version.
    if (name === 'run_game') plan.version = result.version ?? null;
    else if (create || name==='forge_resonance' || (MODIFYING_TOOLS.has(name) && !result.readOnly)) {
      const current = result.game || (create && await agent.gameService?.getById(result.gameId));
      if (!current?.id) { step.status = 'running'; break; }
      bind(plan,current);
    }
  }
  const done = count(plan);
  plan.status = done === plan.steps.length ? 'completed' : 'paused';
  if (!checkpoint(true)) return finish(progress(plan) + '保存进度失败，请核对作品。');
  if (plan.steps.some(s=>s.status==='running')) return finish(progress(plan) + '写入结果待核对，请先检查作品。');
  const failed = plan.steps.find(s=>s.status==='failed');
  return finish(progress(plan) + (failed ? '第 ' + (done+1) + ' 步未完成。' + failed.detail :
    plan.status === 'completed' ? '全部步骤已执行。' : '发送「继续计划」可从第 ' + (done+1) + ' 步接着做。'));
}
