import { randomUUID } from 'node:crypto';
import { toolLabel } from '../../shared/genplay.js';
import { MODIFYING_TOOLS } from './undoManager.js';
import { fieldError } from './actionContract.js';
import { createGenPlayTurn } from './genplayRuntime.js';

// A resumable step has a single target. Never replay publication, deletion,
// community actions or a second creation as a side effect of "continue".
const creates = new Set(['create_game','weave_world','generate_game_template']);
const supported = new Set([...creates, 'tweak_params','edit_config_field','apply_style_theme',
  'play_test','run_game','debug_game','lint_scripts','audit_accessibility','analyze_fun_factor',
  'describe_game','build_playable','compose_music','configure_physics','generate_tutorial',
  'apply_scenario','balance_game','configure_presentation','compare_feel']);
const commands = new Map([
  ['查看计划','show'],['计划进度','show'],['查看创作计划','show'],
  ['执行计划','run'],['按计划执行','run'],['继续计划','run'],['继续执行计划','run'],
  ['执行下一步','next'],['只做下一步','next'],['取消计划','cancel'],['更新计划版本','refresh'],
]);
const previewPrefix = /^(?:请|帮我)?(?:先规划|只规划|先列计划|只列计划|创作计划|制定计划|预览计划|计划(?=[：:]))[，,：:\s]*/;
const separators = /(?:然后|接着|最后|之后|再(?=把|将|用|调|设置|应用|自动|试玩|运行|检查|导出|给|为|生成|添加|修改)|→|->|[；;\n]|\bthen\b)(?:[，,\s]*)/i;

function parseStep(agent, text, index) {
  const {name,args} = agent.planner.detectIntent(text,[]);
  const params = {...args};
  delete params.gameId;
  const create = creates.has(name);
  let problem;
  if (!supported.has(name) || !agent.tools.has(name) || /[?？]|如果|不要|暂不|别改|先别|是否|能否|怎么|如何|发布|删除|分享|上线|game#|#[-\w]+|\b(?:publish|delete|share|don't)\b/i.test(text)) {
    problem = '请改成明确的单项创作操作。发布、删除和分享需单独下达指令。';
  } else if (create && index !== 0) problem = '新建作品只能作为第一步。';
  else if (name === 'tweak_params' && !Object.keys(params).length) problem = '请写明调整对象和数值。';
  else if (name === 'edit_config_field' && !params.path) problem = '请写明配置字段。';
  else if (name === 'apply_style_theme' && !params.theme) problem = '请指定主题，例如深海或像素。';
  else if (name === 'compare_feel' && params.mode) problem = '录制与回顾实玩请在工作室中单独操作。';
  else if (create && name === 'create_game' && !params.genre && !params.name) problem = '请给出游戏名或玩法类型。';
  else problem = fieldError(agent.tools.get(name).parameters,create ? params : {...params,gameId:'selected'});
  return {name,params,create,problem};
}

function makeStep(agent,text,i) {
  const {name,problem} = parseStep(agent,text,i);
  return { text, label:problem ? '需要调整' : toolLabel(name),
    status:problem ? 'blocked' : 'pending', ...(problem ? {detail:problem} : {}) };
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
  return structuredClone(publicData);
}

// Re-parse the original step from memory on resume. Never trust stored executable
// arguments or accept an edited target from the client.
export async function runCreationPlan(agent, request) {
  const {sessionId,context,signal,emit,message} = request;
  const focusGameId = message.trim().match(/\s+game#([\w-]+)$/i)?.[1] || request.focusGameId;
  const text = message.trim().replace(/\s+game#[\w-]+$/i,'').trim();
  const explicit = previewPrefix.test(text);
  const edit = text.match(/^(?:把|将)?第\s*(\d+)\s*步(?:改为|改成|换成|[：:])\s*([\s\S]+)$/);
  const command = commands.get(text.replace(/[。！!]$/,'')) || (edit && 'edit');
  const parts = text.replace(previewPrefix,'').split(separators).map(p=>p.trim().replace(/[，,。]+$/,'').replace(/^(?:先|第一步[：:]?)\s*/,'')).filter(Boolean);
  if (!request.planId && !command && !explicit && (parts.length < 2 || /[?？]|能否|怎么|如何|如果|是否/.test(text))) return null;
  let plan = agent.memory.getPlan(sessionId);
  const turn = createGenPlayTurn(agent,{sessionId,context,emit,signal,focusGameId});
  const finish = reply => agent.finishMessage({ ...turn.state,sessionId,message,turn,emit,signal,
    runtime:'genplay-local',reply,intent:{name:'creation_plan',args:{}},creationPlan:snapshot(plan) });
  const checkpoint = (durable=false) => {
    plan.revision = randomUUID();
    if (agent.memory.setPlan(sessionId,plan,durable) === false) return false;
    emit?.({type:'creation_plan',plan:snapshot(plan)});
    return true;
  };
  if (request.planId && (!command || request.planId !== plan?.revision)) {
    return finish('旧计划已失效，请核对最新进度。');
  }
  if (!command) {
    if (!parts.length || parts.length > 12 || parts.some(p=>p.length>500)) {
      return explicit ? finish('请列出 1 至 12 步，每步最多 500 字。') : null;
    }
    const steps = parts.map((p,i)=>makeStep(agent,p,i));
    if (!explicit && steps.some(s=>s.status==='blocked')) return null;
    const first = parseStep(agent,parts[0],0);
    if (!explicit && !first.create && !focusGameId) return null;
    if (plan && !['completed','cancelled'].includes(plan.status)) {
      return finish('当前计划还有未完成的步骤。可以继续计划，或先取消计划再安排新任务。');
    }
    const target = !first.create && focusGameId;
    const game = target && await agent.gameService?.getById(target);
    if (target && !game) return finish('没有找到当前作品，请选中作品后重新规划。');
    plan = {id:randomUUID(),status:'ready',steps};
    if (game) bind(plan,game);
    agent.planMemory.clear(sessionId);
    checkpoint();
    if (explicit) {
      const blocked = steps.findIndex(s=>s.status==='blocked');
      const hint = blocked >= 0 ? '请先调整第 ' + (blocked+1) + ' 步。' : '可以修改步骤，也可以选择执行。';
      return finish('已排好 ' + steps.length + ' 步，尚未执行。' + hint);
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
    if (command === 'edit') {
      const i = Number(edit[1])-1;
      if (!plan.steps[i] || ['done','running'].includes(plan.steps[i].status)) return finish('只能调整未执行或失败的步骤。');
      if (edit[2].length>500 || separators.test(edit[2])) return finish('请用一句话描述一个步骤。');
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
  const first = parseStep(agent,plan.steps[next].text,next);
  if (first.problem) return finish('第 ' + (next+1) + ' 步需要调整。' + first.problem);
  if (plan.gameId && focusGameId && focusGameId !== plan.gameId) {
    return finish('计划属于《' + plan.gameName + '》，请先切回该作品。');
  }
  if (!first.create || plan.gameId) {
    const target = plan.gameId || focusGameId;
    const game = target && await agent.gameService?.getById(target);
    if (!game) return finish('请选中要执行计划的作品。');
    if (command === 'refresh') {
      bind(plan,game);
      plan.status = 'ready';
      checkpoint();
      return finish('已核对《' + game.name + '》的最新版本。剩余步骤尚未执行。');
    }
    if (plan.gameId && (game.updatedAt ?? null) !== plan.version) {
      plan.status = 'stale';
      checkpoint();
      return finish('作品在计划外发生了修改。核对后可选择「更新计划版本」，再继续剩余步骤。');
    }
    bind(plan,game);
    turn.state.lastGameId = game.id;
  } else if (command === 'refresh') return finish('计划将新建作品，目前无需更新版本。');

  const end = Math.min(plan.steps.length,next+(command==='next' ? 1 : agent.maxSteps));
  const batch = plan.steps.slice(next,end).map((step,i)=>parseStep(agent,step.text,next+i));
  const bad = batch.findIndex(step=>step.problem);
  if (bad >= 0) return finish('第 ' + (next+bad+1) + ' 步需要调整。' + batch[bad].problem);
  emit?.({type:'plan',tools:batch.map(s=>s.name)});
  for (const [offset,action] of batch.entries()) {
    if (!turn.canRun()) break;
    const step = plan.steps[next+offset];
    const {name,params,create} = action;
    if (!create) {
      params.gameId = plan.gameId;
      context.planTarget = {id:plan.gameId,version:plan.version};
    }
    plan.status = 'running';
    Object.assign(step,{status:'running',detail:''});
    if (!checkpoint(true)) {
      step.status = 'failed';
      step.detail = '未能保存进度，已暂停。请检查存储后再继续。';
      break;
    }
    const result = await turn.call(name,params);
    delete context.planTarget;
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
    else if (create || (MODIFYING_TOOLS.has(name) && !result.readOnly)) {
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
