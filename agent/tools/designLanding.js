import { campaignDraft } from '../core/campaignDraft.js';
import { landingAction } from '../../shared/design.js';
import { validResonance, withCampaignRule } from '../../web/src/gameplay/resonance.js';
import { landingConfig } from '../../shared/landing.js';
import { simulate } from './playTest.js';

export function designLandingTool({gameService,memory}) {
  return {
    name:'design_landing',requiresReview:true,reviewEdit:true,
    description:'Select a verified platformer landing from recorded misses. Preserve other islands, movement and rewards. Default to the shortest verified extension without an extra flag. Save only after approval.',
    parameters:{type:'object',required:['gameId'],additionalProperties:false,
      properties:{gameId:{type:'string'},...landingAction.properties}},
    async execute({gameId,stage,platform,mechanic,value,extend,checkpoint,more=[],rule,sessionId,signal,onProgress,reviewedDesign,expectedVersion}) {
      const game=await gameService.getById(gameId);
      if(game?.genre!=='platformer') return {ok:false,error:'请选择平台跳跃作品。'};
      const version=game.updatedAt ?? null;
      if(!reviewedDesign) {
        const group=memory.getReplay(sessionId,gameId,version);
        const matches=group?.landings?.filter(v=>(platform==null || platform===v.platform) &&
          (stage==null || stage===(v.stage ?? 1)) && (mechanic==null || mechanic===(v.mechanic ?? 'width')) &&
          (value==null || value===v.value) &&
          (extend==null || extend===v.extend) && (checkpoint==null ? !v.addFlag : checkpoint===v.checkpoint));
        if(platform!=null && stage==null && new Set(matches?.map(v=>v.stage ?? 1)).size>1) {
          return {ok:false,error:'请指定关卡和落点编号。'};
        }
        const landing=matches?.[0];
        if(!landing) return {ok:false,error:'没有匹配的落点方案。请录下起跳和掉落，再选择「用这局进化」。'};
        return {ok:true,gameId,sourceVersion:version,replayId:group.id,readOnly:true,landing,
          summary:'已验证落点，确认后将另存分支。'};
      }
      if(expectedVersion!==undefined && expectedVersion!==version) return {ok:false,error:'计划或作品已更新，请核对后再试玩。'};
      if(rule && !validResonance('platformer',rule)) return {ok:false,error:'请选择有效的规则范围。'};
      const layout=[{stage,platform,mechanic,value,extend,checkpoint},...more].reduce(landingConfig,game.config);
      const config=rule ? withCampaignRule(layout,rule) : layout;
      const {proof}=await simulate({compare:true,landingCheck:true,config},signal,onProgress);
      if(!proof) return {ok:false,error:'未能连续通过三关，原作保持不变。'};
      if(signal?.aborted) return {ok:false,error:'已停止。'};
      if(expectedVersion!==undefined && (await gameService.getById(gameId))?.updatedAt!==version) {
        return {ok:false,error:'计划或作品已更新，请核对后再试玩。'};
      }
      const draft=campaignDraft(game,game.name.slice(0,42)+' · Sky Step',config);
      draft.platform??='web';
      draft.description??='';
      const branch=await gameService.create(draft);
      return {ok:true,game:branch,gameId:branch.id,proof,summary:'关卡已另存为独立作品。',
        editorActions:[{type:'studio:select-game',payload:{gameId:branch.id}},{type:'sidebar:refresh-list'}]};
    },
  };
}
