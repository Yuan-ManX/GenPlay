import { landingConfig } from '../../shared/landing.js';
import { campaignAction } from '../../shared/design.js';
import { practiceStages } from '../../web/src/gameplay/practice.js';
import { validScope, validResonance, withCampaignRule } from '../../web/src/gameplay/resonance.js';
import { campaignDraft } from '../core/campaignDraft.js';
import { simulate } from './playTest.js';

export function directCampaignTool({gameService,memory}) {
  return {
    name:'direct_campaign',requiresReview:true,reviewEdit:true,
    description:'Plan scene-specific rules for one existing platformer, shooter or adventure. Use fromReplay only for a group with multiple recorded scenes. Otherwise scout the campaign with three simulated routes per scene. Never supply rules yourself.',
    parameters:{type:'object',required:['gameId'],additionalProperties:false,properties:{
      gameId:{type:'string'},fromReplay:{type:'boolean'},seed:{type:'integer',minimum:0,maximum:0xffffffff},
      ...campaignAction.properties,
    }},
    async execute({gameId,sessionId,fromReplay,seed=42,rules,repairs,signal,onProgress,expectedVersion,reviewedDesign}) {
      const game=await gameService.getById(gameId);
      const stages=game && practiceStages(game.genre,game.config);
      if(!stages?.length) return {ok:false,error:'请选择射击、平台跳跃或收集探险作品。'};
      const {genre,config}=game;
      const sourceVersion=game.updatedAt ?? null;
      const stale={ok:false,error:'作品已更新，请重新编排战役。'};
      if(config.resonance?.mode==='off') return {ok:false,error:'请先启用共鸣规则。'};
      if(!reviewedDesign) {
        if(rules || repairs) return {ok:false,error:'请在战役计划里选择已验证的方案。'};
        const group=fromReplay && memory.getReplay(sessionId,gameId,sourceVersion);
        const {campaign}=fromReplay ? group || {} :
          await simulate({compare:true,director:true,genre,config,seed},signal,onProgress);
        if(!campaign) return {ok:false,error:fromReplay ? '请在两个不同场景录制动作，再选择「用这局进化」。' :
          '没有可新增的场景规则。已保留现有设置。'};
        return {ok:true,gameId,sourceVersion,readOnly:true,campaign,...(group && {replayId:group.id}),
          summary:fromReplay ? '已按实玩分场景复测。请先试玩，再另存战役。' :
            '已用独立路线验证首访和重访。可逐场景切换方案，确认后另存战役。'};
      }
      if(expectedVersion!==undefined && expectedVersion!==sourceVersion) return stale;
      if(!rules?.length || new Set(rules.map(r=>r.scope)).size!==rules.length ||
          rules.some(r=>!r.scope || !validScope(genre,r.scope,stages.length) || !validResonance(genre,r)
            || (genre==='shooter' && !r.scope.includes('.')) || config.stageRules?.[r.scope] || config.stageRules?.[r.scope[0]])) {
        return {ok:false,error:'请选择有效的规则范围。'};
      }
      const layout=repairs ? repairs.reduce(landingConfig,config) : config;
      const combined=rules.reduce(withCampaignRule,layout);
      if(genre==='platformer') {
        const {proof}=await simulate({compare:true,landingCheck:true,config:combined},signal,onProgress);
        if(!proof) return {ok:false,error:'未能连续通过三关，原作保持不变。'};
        if(expectedVersion!==undefined && (await gameService.getById(gameId))?.updatedAt!==sourceVersion) return stale;
      }
      const draft=campaignDraft(game,game.name.slice(0,44)+' · Encore',combined);
      signal?.throwIfAborted();
      const branch=await gameService.create(draft);
      return {ok:true,gameId:branch.id,game:branch,summary:'战役已另存为一份新草稿。',
        editorActions:[{type:'studio:select-game',payload:{gameId:branch.id}},{type:'sidebar:refresh-list'}]};
    },
  };
}
