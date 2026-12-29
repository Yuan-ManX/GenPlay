import { extraTuning, openingProfiles } from '../../shared/opening.js';
import { branchRule, creationRule, rulePatch, ruleProblem } from '../../shared/campaignDesign.js';
import { scoreProblem } from '../../shared/weaveScore.js';
import { companionGenres, isCompanion } from '../../web/src/gameplay/companion.js';
import { arrangeRooms, roomSetProblem, roomDraft } from '../../shared/phaseRooms.js';
import { composeMotion } from '../../shared/companion.js';
import { briefSchema, designActions, designSchema } from '../../shared/design.js';
import { toolLabel } from '../../shared/genplay.js';
import { getTemplate } from '../templates/gameTemplates.js';
import { fieldError } from './actionContract.js';
import { runSession } from './agentKernel.js';

// Resolve only fields in the design vocabulary, including when resuming from disk.
// Target identity is assigned by the plan executor after the creator approves.
export function designAction(agent, action, index) {
  const {name, params} = action;
  const create = name === 'create_game' || name === 'weave_world';
  const fork = name==='forge_resonance';
  const tool = Object.hasOwn(designActions,name) && agent.tools.get(name);
  const problem = !tool || ((create || fork) && index !== 0) ? '此步骤不可用。'
    : fieldError(designActions[name],params)
      || fieldError(tool.parameters,create ? params : {...params,gameId:'selected'})
      || (name==='create_game' && params.resonance && ruleProblem(params.genre,params.resonance))
      || (name==='design_rooms' && roomSetProblem(params.rooms))
      || (name==='animate_companion' && !isCompanion(params.spec) && '关键帧须从 0 到 100 依次排列。')
      || (fork && ruleProblem(action.genre,params))
      || (name==='weave_world' && scoreProblem(params.rules,params.melody))
      || (!Object.keys(params).length && name === 'tweak_params' ? '请提供调整数值。' : null)
      || (Object.values(params).some(v=>typeof v==='string' && !v.trim()) ? '请填写完整参数。' : null);
  return {name,params:structuredClone(params),create,problem};
}

export function compileDesign(agent, proposal, game, previousTrial) {
  const error = fieldError(designSchema,proposal);
  if (error) return {error};
  const {create_game:create, weave_world:weave, forge_resonance:fork, tweak_params:tuning} = proposal;
  if ([create,weave,fork].filter(Boolean).length>1) return {error:'Choose only one creation tool.'};
  if (!create && !weave && !game) return {error:'Choose create_game or weave_world to start a new game.'};
  if (!Object.keys(proposal).length) return {error:'Include a design action.'};
  if ((weave || (!create && game?.genre==='weave')) && proposal.apply_style_theme) return {error:'Use sky for a Weave world.'};
  if (proposal.design_rooms && (weave || (create?.genre ?? game?.genre)!=='adventure')) {
    return {error:'请选择收集探险作品。'};
  }
  if (proposal.animate_companion && !companionGenres.includes(weave ? 'weave' : create?.genre ?? game?.genre)) {
    return {error:'当前玩法暂不支持动态伙伴。'};
  }
  if (tuning) {
    const config = create ? getTemplate(create.genre).config : weave ? {} : game.config;
    for (const field of Object.keys(tuning)) {
      if (Object.hasOwn(extraTuning,field)) {
        const profile=openingProfiles[create?.genre ?? game?.genre];
        if (profile?.param!==field || !Number.isFinite(config?.[profile.group]?.[profile.key])) {
          return {error:'Unsupported tuning field for this game. Omit ' + field};
        }
        continue;
      }
      const actor = field.startsWith('enemy') ? 'enemy' : 'player';
      const key = field.replace(/^enemy/,'').toLowerCase();
      if (field === 'difficulty' ? !config?.player && !config?.enemy : !Number.isFinite(config?.[actor]?.[key])) {
        return {error:'Unsupported tuning field for this game. Omit ' + field};
      }
    }
  }
  const trial = !create && !weave && previousTrial?.id===game?.id ? previousTrial : null;
  const design = {...proposal,play_test:{duration:trial?.duration ?? 5,seed:trial?.seed ?? 42,...proposal.play_test}};
  if (create) {
    const rule=creationRule(create.genre,create.description,create.resonance);
    if (rule) design.create_game={...create,resonance:rule};
  }
  if (fork) {
    const rule=branchRule(game,fork);
    if (!Object.keys(fork).length || !rule) return {error:'请指定分支的动作或要更改的参数。'};
    design.forge_resonance=rule;
  }
  if (design.weave_world) {
    const world = design.weave_world;
    design.weave_world = {sky:'tide',voice:'bell',motion:'ripple',branching:false,...world,
      rules:world.rules.map(rule=>({every:1,...rule}))};
  }
  if (design.compose_music) design.compose_music = {bars:4,seed:42,...design.compose_music};
  const steps = [];
  for (const name of Object.keys(designActions)) {
    if (!Object.hasOwn(design,name)) continue;
    const action = {name,params:design[name]};
    if (name==='forge_resonance') action.genre=game.genre;
    if (name==='animate_companion') action.genre=weave ? 'weave' : create?.genre ?? game?.genre;
    const {problem} = designAction(agent,action,steps.length);
    if (problem) return {error:name + ' ' + problem};
    steps.push({text:toolLabel(name),status:'pending',action});
  }
  return {steps};
}

// A dedicated review session has one virtual tool. Successful calls produce
// a draft in memory. No studio tool, game store or recording is passed to it.
export async function draftDesign(agent,{brief,game,previousTrial,signal,genre,theme,world,fork}) {
  const name = 'propose_design';
  const schema = {name,description:'Propose one reviewable game design. Include only requested changes.',parameters:briefSchema};
  let steps, attempts = 0;
  const tool = {...schema,label:'创作计划',async execute(_id,proposal) {
    if (fork && !proposal.forge_resonance) return {content:[{type:'text',text:'Use forge_resonance.'}],isError:true};
    if ((world && !proposal.weave_world) || (genre && !proposal.create_game)) {
      return {content:[{type:'text',text:world ? 'Use weave_world.' : 'Use create_game.'}],isError:true};
    }
    // A choice made in the editor wins over a guessed genre or theme.
    if (genre) proposal.create_game.genre = genre;
    if (proposal.create_game) {
      const create=proposal.create_game;
      const requested=creationRule(create.genre,brief);
      if (requested) create.resonance={...requested,...create.resonance,...rulePatch(brief)};
    }
    if (theme) proposal.apply_style_theme = theme;
    if (proposal.design_rooms) {
      const existing=proposal.create_game ? undefined : game?.config?.phaseRooms;
      const rooms=arrangeRooms(existing,{...(!existing && {count:3}),...proposal.design_rooms});
      if (!rooms) return {content:[{type:'text',text:'Replace one existing room at a time.'}],isError:true};
      proposal.design_rooms=roomDraft(rooms,proposal.design_rooms,proposal.create_game ? null : game?.config);
    }
    if (proposal.animate_companion) {
      const existing=proposal.create_game || proposal.weave_world ? undefined : game?.config?.companion;
      const spec=composeMotion(existing,proposal.animate_companion);
      if (!spec) return {content:[{type:'text',text:'Set event and key times in ascending order from 0 to 100.'}],isError:true};
      proposal.animate_companion={spec};
    }
    const result = compileDesign(agent,proposal,game,previousTrial);
    steps = result.steps;
    return {content:[{type:'text',text:result.error || 'Ready for review'}],isError:!!result.error};
  }};
  const focused = game ? {
    genre:game.genre, resonance:game.config?.resonance, playerFields:Object.keys(game.config?.player || {}).slice(0,16),
    enemyFields:Object.keys(game.config?.enemy || {}).slice(0,16),
    lastPlaytest:previousTrial?.id===game.id ? previousTrial : undefined,
  } : null;
  await runSession({
    provider:agent.provider,signal,tools:[tool],schemas:()=>[schema],
    messages:[{role:'system',content:[
      'Call propose_design once. You are drafting, never executing. Correct a rejected proposal once.',
      'Respect the selected genre, art style and language of the brief. Preserve the core loop in description.',
      'Create a game if no focus or the user asks for a new one. Otherwise omit creation fields.',
      'For requested campaign chains use create_game.resonance on new games or forge_resonance on existing games. On a branch specify only fields the creator wants changed.',
      'Weave rules can require a previous event within two beats (after), remember a mark on run completion (remember), and gate later runs on it (requires). Pair each required mark with an attainable earning rule. Sync rule sky, voice and motion with gameplay.',
      'Use weave_world for a musical star map with event rules. Map actions to effects, sounds and motion.',
      'For a 3D diorama include view with sky dusk, tide or frost. Set move to glide or follow for replay. On an existing board, view alone preserves the layout. Include count when creating a new board.',
      'For adventure levels use design_rooms with seed and count or supply rooms of 5 rows x 9 tiles. @ start, > exit, . floor, # wall, * crystal, o switch, A amber gate, B tide gate. Start amber. Collect all crystals then exit.',
      'For requested companions use animate_companion, optional event and clip in frames at 60fps with ordered keys at 0 to 100 percent. Available on adventure, shooter, platformer, racing, breakout, snake and weave.',
      'Use tuning only for supported fields. Include music or theme only on request. A playtest is appended automatically.',
      'Focused game data: ' + JSON.stringify(focused),
    ].join('\n')},{role:'user',content:brief}],
    canRun:()=>!signal?.aborted && !steps && attempts<2,
    admit(calls) {
      if (calls.length!==1 || calls[0].name!==name) return [];
      return calls;
    },
    onResult(){ attempts++; },
    finishTurn(){},
  });
  return steps;
}
