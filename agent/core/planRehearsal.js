import { canRehearse } from '../../shared/design.js';
import { runAction } from './agentKernel.js';
import { designAction } from './designPlanner.js';
import { createGameTool } from '../tools/createGame.js';
import { weaveWorldTool } from '../tools/weaveWorld.js';
import { applyStyleThemeTool } from '../tools/applyStyleTheme.js';
import { tweakParamsTool } from '../tools/tweakParams.js';
import { forgeResonanceTool } from '../tools/forgeResonance.js';
import { playTestTool } from '../tools/playTest.js';

const factories=[createGameTool,weaveWorldTool,applyStyleThemeTool,tweakParamsTool,forgeResonanceTool,playTestTool];

// Never return a world id, saved history, scripts or editor actions. Both
// sides of the comparison start with private game state.
function playable({name,genre,config,theme,vfx,environment}) {
  return structuredClone({name,genre,config,theme,vfx,environment});
}

export async function rehearsePlan(agent,{sessionId,planId},signal) {
  const plan=agent.memory.getPlan(sessionId);
  const stale={ok:false,error:'计划或作品已更新，请核对后再试玩。'};
  if (!canRehearse(plan) || plan.revision!==planId || agent.activeSessions.has(sessionId)) return stale;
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
  let check;
  for (const {name,params,create} of actions) {
    if (signal?.aborted) return stale;
    const tool=tools.get(name);
    const args=create ? params : {...params,gameId:'preview'};
    const result=await runAction(name,args,{...tool,label:name,async execute(_id,input) {
      const details=await tool.execute(input);
      return {content:[],details,isError:!details.ok};
    }},signal);
    const data=result.details;
    if (!data?.ok) return {ok:false,error:data?.error || '无法试演当前计划。'};
    if (name==='play_test') {
      const {frames,score,outcome,seed,duration,issues,resonance}=data;
      check={frames,score,outcome,seed,duration,issues,resonance};
    } else if (create && actions.length>2) before=playable(draft);
  }
  if (signal?.aborted || agent.memory.getPlan(sessionId)?.revision!==planId) return stale;
  if (source) {
    const latest=await agent.gameService.getById(plan.gameId);
    if (!latest || (latest.updatedAt ?? null)!==plan.version) return stale;
  }
  return {ok:true,game:playable(draft),before:before || undefined,check};
}
