import { companionGenres, isCompanion } from '../../web/src/gameplay/companion.js';
import { companionSchema, composeMotion, motionFields } from '../../shared/companion.js';

const request={type:'object',required:['gameId'],additionalProperties:false,
  properties:{gameId:{type:'string'},...motionFields}};

export function animateCompanionTool({gameService}) {
  return {
    name:'animate_companion',requiresReview:true,reviewEdit:true,
    description:'Draft a reactive lantern fox for adventure, shooter, platformer, weave, racing, snake or breakout. For a custom action pass event and clip (duration in frames at 60 fps, keys sorted by at from 0 to 100). Energy changes tempo. Use duration with event to retime only that reaction without changing any keys. Preserves other keys. Wait for review.',
    providerParameters:request,
    parameters:{...request,properties:{...request.properties,spec:companionSchema}},
    async execute({gameId,spec,reviewedDesign,expectedVersion,...fields}) {
      const game=await gameService.getById(gameId);
      if (!game || !companionGenres.includes(game.genre)) return {ok:false,error:'当前玩法暂不支持动态伙伴。'};
      const motion=spec ?? composeMotion(game.config?.companion,fields);
      if (!isCompanion(motion)) return {ok:false,correctable:true,error:'关键帧须从 0 到 100 依次排列。'};
      if (!reviewedDesign || !spec) return {ok:true,readOnly:true,gameId,motion,
        sourceVersion:game.updatedAt ?? null,summary:'伙伴动作已起草，可编辑关键帧或试演。'};
      const config={...game.config,companion:motion};
      const updated=await gameService.update(gameId,{config},expectedVersion ?? game.updatedAt);
      if (!updated) return {ok:false,error:'作品版本已改变，请重新核对计划。'};
      return {ok:true,game:updated,gameId,summary:'动态伙伴已加入作品。',
        editorActions:[{type:'studio:patch-config',gameId,payload:{
          after:updated.config,tab:'motion',version:updated.updatedAt,changes:['动态伙伴'],
        }}]};
    },
  };
}
