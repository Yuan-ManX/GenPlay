import { openingProfiles } from '../../shared/opening.js';
import { canRehearse } from '../../shared/design.js';
import { runAction } from './agentKernel.js';
import { designAction } from './designPlanner.js';
import { createGameTool } from '../tools/createGame.js';
import { weaveWorldTool } from '../tools/weaveWorld.js';
import { applyStyleThemeTool } from '../tools/applyStyleTheme.js';
import { tweakParamsTool } from '../tools/tweakParams.js';
import { forgeResonanceTool } from '../tools/forgeResonance.js';
import { playTestTool } from '../tools/playTest.js';
import { studyOpeningTool } from '../tools/studyOpening.js';
import { directCampaignTool } from '../tools/directCampaign.js';
import { designLandingTool } from '../tools/designLanding.js';
import { designBoardTool } from '../tools/designBoard.js';
import { designSprintTool } from '../tools/designSprint.js';
import { designRoomsTool } from '../tools/designRooms.js';
import { animateCompanionTool } from '../tools/animateCompanion.js';

const factories=[directCampaignTool,designLandingTool,designBoardTool,designSprintTool,designRoomsTool,animateCompanionTool,studyOpeningTool,createGameTool,weaveWorldTool,applyStyleThemeTool,tweakParamsTool,forgeResonanceTool,playTestTool];

// Never return a world id, saved history, scripts or editor actions. Both
// sides of the comparison start with private game state.
function playable({name,genre,config,theme,vfx,environment}) {
  return structuredClone({name,genre,config,theme,vfx,environment});
}

export async function rehearsePlan(agent,{sessionId,planId},signal) {
  if (agent.activeSessions.has(sessionId)) return {ok:false,error:'计划或作品已更新，请核对后再试玩。'};
  return projectPlan(agent,sessionId,planId,signal);
}

export async function projectPlan(agent,sessionId,planId,signal) {
  const plan=agent.memory.getPlan(sessionId);
  const stale={ok:false,error:'计划或作品已更新，请核对后再试玩。'};
  if (!canRehearse(plan) || plan.revision!==planId) return stale;
  const actions=plan.steps.map((step,index)=>designAction(agent,step.action,index));
  if (actions.some(a=>a.problem)) return stale;
  const source=plan.gameId && await agent.gameService.getById(plan.gameId);
  if (!actions[0].create && (!source || (source.updatedAt ?? null)!==plan.version)) return stale;
  let draft=source && playable(source);
  let before=draft && structuredClone(draft);
  const store={
    getById:async id=>draft && id==='preview' ? {...draft,id} : null,
    create:async data=>(draft={...data,id:'preview'}),
    update:async (id,data)=>(draft={...draft,...data,id}),
  };
  // Use the same tool schemas, validation, execution and playtest worker as
  // the live studio. These instances only have a disposable game service.
  const tools=new Map(factories.map(factory=>{
    const tool=factory({gameService:store});
    return [tool.name,tool];
  }));
  async function perform(name,args,reviewedDesign=true) {
    const tool=tools.get(name);
    const result=await runAction(name,args,{...tool,label:name,async execute(_id,input,actionSignal) {
      const simulating=tool.requiresReview || name==='play_test';
      const details=await tool.execute({...input,...(simulating && {signal:actionSignal}),
        ...(tool.reviewEdit && {reviewedDesign})});
      return {content:[],details,isError:!details.ok};
    }},signal);
    return result.details;
  }
  let check,opening,sprintProof,boardProof,landingProof;
  for (const {name,params,create} of actions) {
    if (signal?.aborted) return stale;
    const data=await perform(name,create ? params : {...params,gameId:'preview'});
    if (!data?.ok) return {ok:false,error:data?.error || '无法试演当前计划。'};
    if (name==='design_landing') landingProof=data.proof;
    if (name==='design_board') boardProof=data.proof;
    if (name==='design_sprint') sprintProof=data.proof;
    if (name==='play_test') {
      const {frames,score,outcome,seed,duration,issues,resonance}=data;
      check={frames,score,outcome,seed,duration,issues,resonance,companion:data.companion,guide:data.guide};
    } else if (create && name!=='design_board' && name!=='design_sprint' && actions.length>2) before=playable(draft);
  }
  // A reachable route may still fail under real guard movement. The same
  // review tool can search for a winning variant without writing to draft.
  let patrol;
  if (!signal?.aborted && check?.guide?.hp===0 && actions.some(a=>a.name==='design_rooms')) {
    const test=await perform('design_rooms',{gameId:'preview',tunePatrols:true},false);
    if (test?.patrol && test.guide.won) {
      patrol={change:test.patrol,guide:test.guide,rooms:test.roomDraft.rooms};
    }
  }
  // A secondary study may fail or time out without invalidating the playable draft.
  if (!signal?.aborted && !plan.opening && !plan.branch && !actions.some(a=>tools.get(a.name)?.reviewEdit) && actions.length<12 && Object.hasOwn(openingProfiles,draft.genre)) {
    const study=await perform('study_opening',{gameId:'preview',seed:check.seed});
    if (study?.ok) opening=study.opening;
  }
  if (signal?.aborted || agent.memory.getPlan(sessionId)?.revision!==planId) return stale;
  if (source) {
    const latest=await agent.gameService.getById(plan.gameId);
    if (!latest || (latest.updatedAt ?? null)!==plan.version) return stale;
  }
  const scope=actions[0].name==='forge_resonance' && actions[0].params.scope;
  return {ok:true,game:playable(draft),...(scope && {scope}),before:before || undefined,check,...(landingProof && {landingProof}),...(boardProof && {boardProof}),...(sprintProof && {sprintProof}),...(opening && {opening}),...(patrol && {patrol})};
}
