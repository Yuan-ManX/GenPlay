import { landingParams } from '../../shared/landing.js';
import { projectPlan } from './planRehearsal.js';
import { canRehearse, designActions } from '../../shared/design.js';
import { arrangeRooms, roomDraft } from '../../shared/phaseRooms.js';
import { composeMotion } from '../../shared/companion.js';
import { sceneEffectSchema, branchPatch, creationRule, rulePatch, ruleProblem } from '../../shared/campaignDesign.js';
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
const combineCommands=new Set(['合并实玩改动','combine replay edits','リプレイの変更を統合','리플레이 변경 합치기','combinar cambios de repeticiones']);
const campaignCommands=['战役导演','编排战役','campaign director','direct campaign','キャンペーン演出','캠페인 연출','dirigir campaña'];
const recordedCampaign=['从实玩编排战役','direct campaign from replays','リプレイでキャンペーン演出','리플레이로 캠페인 연출','dirigir campaña con repeticiones'];
const commands = new Map([
  ...[...campaignCommands,...recordedCampaign].map(text=>[text,'campaign']),
  ...[...combineCommands].map(text=>[text,'branch']),
  ['动态伙伴','motion'],['animate companion','motion'],['motion companion','motion'],
  ['動く相棒','motion'],['움직이는 동료','motion'],['compañero animado','motion'],
  ['实玩分支','branch'],['从实玩生成分支','branch'],['branch from replays','branch'],
  ['リプレイから分岐','branch'],['리플레이로 분기 만들기','branch'],['crear rama desde repeticiones','branch'],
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

function landingBrief(prompt) {
  if (['从实玩修复落点','repair landing from replays','リプレイから着地を調整',
    '리플레이로 착지 조정','ajustar aterrizaje con repeticiones'].includes(prompt)) return {};
  const timed=prompt.match(/^(?:调整|修复)第([一二三123])关第(\d+)个?(移动平台|易碎平台|弹簧|落点)$/)
    || prompt.match(/^repair stage ([123]) (lift|crumble|spring|landing) (\d+)$/);
  if(timed) {
    const zh=prompt.endsWith('点') || /[台簧]$/.test(prompt);
    const kind=timed[zh?3:2];
    return {stage:Number(timed[1]) || '一二三'.indexOf(timed[1])+1,platform:Number(timed[zh?2:3]),
      mechanic:({移动平台:'lift',易碎平台:'crumble',弹簧:'spring',落点:'width',landing:'width'})[kind] || kind};
  }
  const zh=prompt.match(/^(?:保留第一跳[，, ]*)?(?:只)?(?:修复|调整|加宽)第([一二三四五六七八九]|\d+)个?落点([，, ]*(?:加|添加)检查点)?$/);
  const en=prompt.match(/^repair landing (\d+)( with checkpoint)?$/);
  const match=zh || en;
  if (!match) return null;
  const platform=Number(match[1]) || '一二三四五六七八九'.indexOf(match[1])+1;
  if(prompt.startsWith('保留第一跳') && platform===1) return {conflict:true};
  return {platform,stage:1,mechanic:'width',...(match[2] && {checkpoint:true})};
}

function boardBrief(text) {
  const prompt=text.trim().toLowerCase().replace(/[。！!]$/,'');
  if (['从实玩生成较短关卡','evolve a shorter board from replays'].includes(prompt)) return {fromReplay:true,pace:'shorter'};
  if (['从实玩生成较长关卡','evolve a longer board from replays'].includes(prompt)) return {fromReplay:true,pace:'longer'};
  if (prompt==='编排当前关卡') return {fresh:false};
  if (['从实玩生成关卡','按实玩进化关卡','evolve board from replays','リプレイから盤面を生成',
    '리플레이로 보드 만들기','crear tablero con repeticiones'].includes(prompt)) return {fromReplay:true};
  const match=prompt.match(/^(?:(?:请)?(?:创建|新建|生成|设计)?(?:一款|一个)?|(?:build|create|generate|design) (?:a )?)(潮门灵蛇|潮汐贪吃蛇|星炉弹球|连锁打砖块|lotus gates|star forge|蓮の門|星の炉|연꽃 문|별의 화로|puertas de loto|forja estelar)(?:[，, ]*(?:种子|seed)\s*[:：=]?\s*(\d+))?$/);
  if (match) return {fresh:true,genre:/潮|lotus|蓮|연꽃|loto/.test(match[1])?'snake':'breakout',seed:Number(match[2] ?? 4399)};
}

function sprintBrief(text) {
  const prompt=text.trim().toLowerCase().replace(/[。！!]$/,'');
  if (['从实玩生成较短赛道','build a shorter track from replays'].includes(prompt)) return {fromReplay:true,pace:'shorter'};
  if (['从实玩生成较长赛道','build a longer track from replays'].includes(prompt)) return {fromReplay:true,pace:'longer'};
  if (prompt==='设计当前赛道') return {fresh:false};
  if (['从实玩生成赛道','按实玩设计赛道','build track from replays','リプレイからコースを作成',
    '리플레이로 트랙 만들기','crear pista desde repeticiones'].includes(prompt)) return {fromReplay:true};
  const match=prompt.match(/^(?:(?:请)?(?:创建|新建|生成|设计)?(?:一条|一个)?(?:落日赛道|飞驰赛道|落日飞驰|赛车赛道)|(?:(?:build|create|design|generate) )?(?:a )?(?:sunset sprint|sprint track)|夕暮れのレース|노을 레이스|carrera al atardecer)(?:[，, ]*(?:种子|seed)\s*[:：=]?\s*(\d+))?$/);
  return match ? {fresh:true,seed:Number(match[1] ?? 4399)} : null;
}

function roomsBrief(text) {
  const raw=text.toLowerCase().replace(/[。！!]$/,'').replace(/３Ｄ/g,'3d');
  if (['优化守卫路线','调整巡逻路线','tune patrols','optimize patrols','巡回ルートを調整','순찰 경로 조정','ajustar patrullas'].includes(raw)) {
    return {fields:{tunePatrols:true},existing:true};
  }
  const camera=raw.match(/^(?:切换到|改为|开启|使用|switch to |enable )?(?:(暮光|潮汐|碧海|霜夜|dusk|tide|lagoon|frost)\s*)?(3d|立体|2d|平面)(?:视角|场景| view| diorama)?$/);
  const sky=word=>({暮光:'dusk',潮汐:'tide',碧海:'tide',lagoon:'tide',霜夜:'frost'})[word] || word || 'dusk';
  if (camera) return {existing:true,fields:{view:{sky:/2d|平面/.test(camera[2]) ? 'flat' : sky(camera[1])}}};
  const style=raw.match(/(?:(暮光|潮汐|碧海|霜夜|dusk|tide|lagoon|frost)\s*)?(?:3d|立体)\s*/);
  const prompt=(style ? raw.replace(style[0],'') : raw).replace(/\s+/g,' ')
    .replace(/(创建|新建|生成|设计|绘制|重绘)\s+/,'$1').replace(/\s*(双相遗迹)/,'$1').trim();
  const numbered=prompt.match(/^(?:重绘|重做|重新生成)第\s*(\d+)\s*间(?:房间|遗迹)?(?:[，, ]*种子\s*[:：=]?\s*\d+)?$|^reroll room (\d+)(?:[, ]+seed\s*[:=]?\s*\d+)?$/);
  if (!numbered && !/^(?:请)?(?:创建|新建|生成|设计|绘制|重绘)?(?:一个)?(?:\d+\s*[间层个])?双相遗迹(?:[，, ]*\d+\s*间)?(?:[，, ]*种子\s*[:：=]?\s*\d+)?$/.test(prompt)
    && !/^(?:(?:build|design|create|generate) )?(?:\d+ )?phase (?:rooms|ruins)(?:[ ,]+\d+ rooms?)?(?:[ ,]+seed\s*[:=]?\s*\d+)?$/.test(prompt)
    && !['双相の遺跡','위상 유적','ruinas de fase'].includes(prompt)) return null;
  const seed=prompt.match(/(?:种子|seed)\s*[:=：]?\s*(\d+)/)?.[1];
  const count=prompt.match(/(\d+)\s*(?:[间层个]|phase|rooms?)/)?.[1];
  const replace=numbered?.[1] || numbered?.[2];
  return {create:/^(?:请)?(?:创建|新建|build |create )/.test(prompt),
    fields:{...(style && {view:{sky:sky(style[1])}}),seed:seed==null ? (replace ? parseInt(randomUUID().slice(0,8),16) : 42) : Number(seed),
      ...(replace ? {replace:Number(replace)} : {count:Number(count ?? 3)})}};
}

function motionBrief(text) {
  const prompt=text.toLowerCase().replace(/[。！!]$/,'');
  if (commands.get(prompt)==='motion') return {};
  const timing=prompt.match(/^(?:把|将)?(?:伙伴的?)?(待机|行动|得分|受击)动作(?:时长)?(?:调到|改成|设为|改为)\s*(\d+(?:\.\d+)?)\s*秒$/)
    || prompt.match(/^(?:set |retime )(?:the )?(?:companion )?(idle|action|score|hurt|hit) (?:animation |reaction )?to (\d+(?:\.\d+)?)\s*(?:s|seconds?)$/);
  if (timing) return {
    event:({待机:'idle',行动:'action',得分:'score',受击:'hurt',hit:'hurt'})[timing[1]] ?? timing[1],
    duration:Math.round(Number(timing[2])*60),
  };
  const motion=prompt.match(/^(?:添加|生成|设计|加入)?(?:一个|一只)?(冰蓝|薄荷|粉色|橙色)?(?:的)?(轻柔|敏捷)?(?:的)?动态伙伴$/)
    || prompt.match(/^(?:add |animate )?(?:an? )?(?:(frost|mint|bloom|ember) )?(?:(gentle|snappy) )?(?:motion |animated )companion$/);
  if (!motion) return null;
  const [,color,tempo]=motion;
  return {
    palette:({冰蓝:'frost',薄荷:'mint',粉色:'bloom',橙色:'ember'})[color] ?? color,
    energy:({轻柔:'gentle',敏捷:'snappy'})[tempo] ?? tempo,
  };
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
  // An explicit companion step belongs to the same draft, even offline.
  const motion=motionBrief(parts.at(-1));
  if (motion && (parts.length===1 || (parts.length===2 && first.create && !first.problem))) {
    const game=parts.length===1 && focusGameId ? await agent.gameService.getById(focusGameId) : null;
    if (!game && parts.length===1) return {error:'请先选中作品。'};
    const spec=composeMotion(game?.config?.companion,motion);
    if (!spec) return {error:'动作时长须在 0.2 到 2.5 秒之间。'};
    const design={animate_companion:{spec}};
    if (parts.length===2) {
      if (first.name==='weave_world') design.weave_world=weaveDesign(first.params);
      else if (first.name==='create_game') design.create_game=first.params;
      else return {};
    }
    return {...compileDesign(agent,design,game,previousTrial),game};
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
    const {steps,error}=compileDesign(agent,{forge_resonance:branchPatch(brief)},game,previousTrial);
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
export async function proposeStudy(agent,{sessionId,emit,signal},result) {
  const {opening,branch,campaign,motion,roomDraft,sprint,boardDraft,gameId,sourceVersion}=result;
  const landing=result.landing ?? branch?.repairs?.[0];
  const fresh=sprint?.fresh || boardDraft?.fresh;
  if (signal?.aborted || (!opening?.choice && !campaign && !branch && !motion && !roomDraft && !sprint && !boardDraft && !landing)) return {};
  const active=agent.memory.getPlan(sessionId);
  if (active && !['completed','cancelled'].includes(active.status)) return {error:'请先试玩或取消当前计划。'};
  const game=fresh ? null : await agent.gameService.getById(gameId);
  if (!fresh && (!game || (game.updatedAt ?? null)!==sourceVersion)) return {error:'计划或作品已更新，请核对后再试玩。'};
  if (signal?.aborted) return {};
  if (result.replayId && result.replayId!==agent.memory.getReplay(sessionId,gameId,sourceVersion)?.id) {
    return {error:'录制已更新，请重新查看回放。'};
  }
  const layout=sprint ? {design_sprint:{track:sprint.track}} : boardDraft && {design_board:{board:boardDraft.board}};
  const design=(campaign || landing) ? {play_test:{duration:10,seed:42}} : layout ? {...layout,...(motion && {animate_companion:{spec:motion}}),play_test:{duration:15,seed:42}} :
    roomDraft ? {design_rooms:roomDraft,...(motion && {animate_companion:{spec:motion}}),play_test:{duration:8,seed:42}} :
    motion ? {animate_companion:{spec:motion},play_test:{duration:8,seed:42}} :
    branch ? {forge_resonance:branch.rule,play_test:{seed:branch.simulation.seed,duration:15}} :
    {tweak_params:{[opening.param]:opening.choice.value},play_test:{seed:opening.base.seed,duration:10}};
  const {steps,error}=compileDesign(agent,design,game);
  if (error) return {error};
  const plan={id:randomUUID(),revision:randomUUID(),status:'ready',steps,...(branch ? {branch} : opening ? {opening} : {})};
  if(campaign) {
    const rules=campaign.scenes.map(s=>s.choices[s.selected].rule);
    const action={name:'direct_campaign',params:{rules,...(campaign.repairs && {repairs:campaign.repairs})}};
    const {problem}=designAction(agent,action,0);
    if(problem) return {error:problem};
    steps.unshift({text:toolLabel(action.name),status:'pending',action});
    plan.campaign=campaign;
  }
  if (landing) {
    const params=landingParams(landing);
    if(branch) {
      params.rule=branch.rule;
      if(branch.repairs.length>1) params.more=branch.repairs.slice(1).map(landingParams);
    }
    const action={name:'design_landing',params};
    const {problem}=designAction(agent,action,0);
    if(problem) return {error:problem};
    steps.unshift({text:toolLabel(action.name),status:'pending',action});
    plan.landing=landing;
  }
  if (roomDraft && result.tileFix) plan.tileFix=result.tileFix;
  if (roomDraft && result.patrol) plan.patrol=result.patrol;
  if (boardDraft?.trials) {
    const {trials,count,tiles,authored,pace,meanFrames}=boardDraft;
    plan.boardStudy={trials,count,tiles,authored,pace,meanFrames};
  }
  if (sprint?.trials) {
    const {trials,count,rescued,changedRows,pace,meanFrames}=sprint;
    plan.sprint={trials,count,rescued,changedRows,pace,meanFrames};
  }
  if (game) bind(plan,game);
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
  const prompt=text.replace(/[。！!]$/,'').toLowerCase();
  const motion=motionBrief(prompt);
  const parts = splitSteps(text.replace(previewPrefix,''));
  const combinedMotion=parts.length===2 && motionBrief(parts[1]);
  const sprint=parts.length===1 || combinedMotion ? sprintBrief(parts[0] || '') : null;
  const board=parts.length===1 || combinedMotion ? boardBrief(parts[0] || '') : null;
  let rooms=parts.length===1 || combinedMotion ? roomsBrief(parts[0] || '') : null;
  if (!rooms && focusGameId && /^(?:生成|设计|添加)\s*(?:\d+\s*个)?(?:程序化)?关卡(?:[，, ]+种子\s*\d+)?$|^generate (?:\d+ )?(?:procedural )?levels?$/i.test(prompt)) {
    const game=await agent.gameService.getById(focusGameId);
    if (game?.genre==='adventure') rooms={fields:{count:Number(prompt.match(/\d+(?=\s*(?:个|levels?|procedural))/)?.[0] ?? 3),
      seed:Number(prompt.match(/种子\s*(\d+)/)?.[1] ?? 42)}};
  }
  const landing=landingBrief(prompt);
  const named=commands.get(prompt) || (landing && 'landing') || (board && 'board') || (sprint && 'sprint') || (rooms && 'rooms') || (motion && 'motion');
  const fromReplay=(named==='campaign' || named==='landing' || named==='recordedOpening' || named==='branch' || board?.fromReplay || sprint?.fromReplay) && typeof patch?.replayId==='string';
  // The board editor can send an unsaved layout for a read-only trial.
  // It supplies no project identity, scores or execution flags.
  const fromBoard=rooms?.fields?.tunePatrols && !request.planId && patch?.patrolStudy;
  const command=patch!==undefined && !fromReplay && !fromBoard ? 'patch' : named || (edit && 'edit');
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
  if (command==='campaign' || command==='landing' || command==='board' || command==='sprint' || command==='rooms' || command==='motion' || command==='opening' || command==='recordedOpening' || command==='branch') {
    if (plan && !['completed','cancelled'].includes(plan.status)) return finish('请先试玩或取消当前计划。');
    plan=null;
    if (combinedMotion?.duration!=null && (combinedMotion.duration<12 || combinedMotion.duration>150)) {
      return finish('动作时长须在 0.2 到 2.5 秒之间。');
    }
    if (landing?.conflict) return finish('第一跳已锁定，请选择其他落点。');
    if (command==='rooms') {
      if (fromBoard) {
        if (fieldError(designActions.design_rooms,fromBoard)) return finish('请检查地图设置。');
        rooms.fields={...fromBoard,tunePatrols:true};
      }
      const {fields}=rooms;
      if ((fields.count ?? fields.replace)<1 || (fields.count ?? fields.replace)>4) return finish('请选择 1 到 4 间。');
      if (fields.seed>0xffffffff) return finish('种子超出范围。');
      if (rooms.create || (!focusGameId && !fields.replace && !rooms.existing)) {
        const design={create_game:{genre:'adventure',name:'Phase Ruins',description:text.slice(0,500)},
          design_rooms:roomDraft(arrangeRooms(null,fields),fields)};
        if (combinedMotion) design.animate_companion={spec:composeMotion(null,combinedMotion)};
        const {steps,error}=compileDesign(agent,design);
        if (error) return finish(error);
        plan={id:randomUUID(),status:'ready',steps};
        agent.planMemory.clear(sessionId);
        checkpoint();
        return finish('已生成房间草稿，可绘制地图或试演。');
      }
    }
    const fresh=board?.fresh || sprint?.fresh;
    if (!focusGameId && !fresh) return finish('请先选中作品。');
    if ((board ?? sprint)?.seed>0xffffffff) return finish('种子超出范围。');
    if (motion?.duration!=null && (motion.duration<12 || motion.duration>150)) {
      return finish('动作时长须在 0.2 到 2.5 秒之间。');
    }
    const layout=board ?? sprint;
    if ((landing || layout?.fromReplay) && fromReplay) {
      const game=await agent.gameService.getById(focusGameId);
      const group=game && agent.memory.getReplay(sessionId,focusGameId,game.updatedAt);
      if (group?.id!==patch.replayId) return finish('录制已更新，请重新查看回放。');
      if (landing) {
        const choice=group.landings?.[patch.landing];
        if (!Number.isInteger(patch.landing) || !choice) return finish('录制已更新，请重新查看回放。');
        Object.assign(landing,landingParams(choice));
      } else if (patch.pace!==undefined) layout.pace=patch.pace;
    }
    const result=command==='campaign'
      ? await turn.call('direct_campaign',{gameId:focusGameId,fromReplay:recordedCampaign.includes(prompt)})
      : command==='landing'
      ? await turn.call('design_landing',{gameId:focusGameId,...landing})
      : command==='board'
      ? await turn.call('design_board',board.fresh ? board : {gameId:focusGameId,...board})
      : command==='sprint'
      ? await turn.call('design_sprint',sprint.fresh ? sprint : {gameId:focusGameId,...sprint})
      : command==='rooms'
      ? await turn.call('design_rooms',{gameId:focusGameId,...rooms.fields})
      : command==='motion'
      ? await turn.call('animate_companion',{gameId:focusGameId,...motion})
      : command==='branch'
      ? await turn.call('study_branch',{gameId:focusGameId,...(combineCommands.has(prompt)?{combine:true}:{option:patch?.option ?? 1})})
      : await turn.call('study_opening',{gameId:focusGameId,requireReplay:command==='recordedOpening',
      seed:command==='recordedOpening' ? 42 : turn.previousTrial?.seed ?? 42});
    if (signal?.aborted) return finish('已停止。');
    if (fromReplay && result.ok && result.replayId!==patch.replayId) {
      return finish('录制已更新，请重新查看回放。');
    }
    if ((result.boardDraft || result.sprint || result.roomDraft) && combinedMotion) {
      const source=fresh ? null : await agent.gameService.getById(focusGameId);
      result.motion=composeMotion(source?.config?.companion,combinedMotion);
    }
    const proposal=await proposeStudy(agent,request,result);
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
    if(plan.campaign && (command==='patch' || command==='edit')) {
      const {scenes}=plan.campaign;
      const choices=patch?.choices;
      const effects=patch?.effects ?? scenes.map(s=>s.effect ?? {});
      if(!canRehearse(plan) || !Array.isArray(choices) || choices.length!==scenes.length ||
          !Array.isArray(effects) || effects.length!==scenes.length ||
          !scenes.every((s,i)=>Number.isInteger(choices[i]) && s.choices[choices[i]] && !fieldError(sceneEffectSchema,effects[i]))) {
        return finish('请在战役计划里选择已验证的方案。');
      }
      if(focusGameId && plan.gameId!==focusGameId) return finish('请切回计划作品。');
      const source=await agent.gameService.getById(plan.gameId);
      if(!source || (source.updatedAt ?? null)!==plan.version) {
        plan.status='stale';
        checkpoint();
        return finish('作品已更新，请重新编排战役。');
      }
      scenes.forEach((s,i)=>{s.selected=choices[i];s.effect=effects[i];});
      plan.steps[0].action.params.rules=scenes.map(s=>({...s.choices[s.selected].rule,...s.effect}));
      checkpoint();
      return finish('已切换场景方案，原作保持不变。');
    }
    if (plan.landing && (command==='patch' || command==='edit')) {
      return finish('落点方案已锁定。如需调整，请取消计划并重新选择。');
    }
    if (command === 'patch') {
      if (patch?.patrol) {
        if (plan.gameId && focusGameId && plan.gameId!==focusGameId) return finish('请切回计划作品。');
        const {patrol}=await projectPlan(agent,sessionId,request.planId,signal);
        const step=plan.steps.find(s=>s.action?.name==='design_rooms');
        if (!step || signal?.aborted || !patrol || ['room','from','to','guard'].some(key=>patrol.change[key]!==patch.patrol[key])) {
          return finish('计划或作品已更新，请核对后再试玩。');
        }
        step.action.params.rooms=patrol.rooms;
        plan.patrol=patrol.change;
        checkpoint();
        return finish('已将守卫调整加入计划，尚未执行。');
      }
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
      if (action.name==='design_board' && action.params?.board?.kind!==step.action.params.board.kind) return finish('请选择贪吃蛇或打砖块作品。');
      const {problem} = designAction(agent,action,i);
      if (problem) return finish('请检查参数。' + problem);
      // Recheck dependent tuning if a genre or actor field changes.
      if (plan.steps.every(s=>s.action)) {
        const proposal = proposalFor(plan.steps.map((s,j)=>i===j ? {action} : s));
        const game = plan.gameId && await agent.gameService.getById(plan.gameId);
        const {error,steps} = compileDesign(agent,proposal,game);
        const motion=plan.steps.find(s=>s.action.name==='animate_companion');
        if (!error && motion && action.name==='create_game') {
          motion.action.genre=steps.find(s=>s.action.name==='animate_companion').action.genre;
        }
        if (error) return finish('新参数与计划不兼容，请检查玩法类型和调参数值。');
      }
      delete plan.opening;
      delete plan.branch;
      delete plan.tileFix;
      delete plan.patrol;
      delete plan.sprint;
      delete plan.boardStudy;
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
      delete plan.branch;
      delete plan.tileFix;
      delete plan.patrol;
      delete plan.sprint;
      delete plan.boardStudy;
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
    if(plan.campaign && first.name==='direct_campaign') {
      if((game.updatedAt ?? null)!==plan.version) {
        plan.status='stale';
        checkpoint();
        return finish('作品已更新，请重新编排战役。');
      }
      if(command==='refresh') return finish(progress(plan));
    }
    if (plan.landing && first.name==='design_landing' && (game.updatedAt ?? null)!==plan.version) {
      plan.status='stale';
      checkpoint();
      return finish('原作已更新，请取消计划并重新录制落点。');
    }
    if (command === 'refresh') {
      delete plan.opening;
      delete plan.branch;
      delete plan.tileFix;
      delete plan.patrol;
      delete plan.sprint;
      delete plan.boardStudy;
      bind(plan,game);
      plan.status = 'ready';
      checkpoint();
      return finish('已核对《' + game.name + '》的最新版本。剩余步骤尚未执行。');
    }
    if (plan.gameId && (game.updatedAt ?? null) !== plan.version) {
      delete plan.opening;
      delete plan.branch;
      delete plan.tileFix;
      delete plan.patrol;
      delete plan.sprint;
      delete plan.boardStudy;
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
      if ((reviewed && name==='create_game') || (step.action && agent.tools.get(name)?.reviewEdit)) context.reviewedDesign=true;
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
    else if (create || name==='direct_campaign' || name==='design_landing' || name==='forge_resonance' || name==='design_board' || name==='design_sprint' || (MODIFYING_TOOLS.has(name) && !result.readOnly)) {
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
