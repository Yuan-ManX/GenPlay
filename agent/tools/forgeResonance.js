import { campaignDraft } from '../core/campaignDraft.js';
import { resonanceEvents, resonanceFields, validScope, withCampaignRule } from '../../web/src/gameplay/resonance.js';
import { branchRule, branchSchema, branchPatch, ruleProblem } from '../../shared/campaignDesign.js';

const events=Object.assign({},...Object.values(resonanceEvents));

export function forgeResonanceTool({gameService}) {
  return {
    name:'forge_resonance',
    description:'Create an independent draft from a campaign. Match 1–4 consecutive actions within span seconds. Shooter kill/graze/pulse/supply, platformer jump/gem/stomp/flag, adventure dash/crystal/stun. charge restores pulse, jump or dash. passage creates a projectile corridor, extra air jump or remembered shortcut. fxDelay/cueDelay/actorDelay/cameraDelay schedule feedback in frames. Use -1 to disable an actor or camera track. On revisiting a lit stage, returnChain replaces chain if specified and returnGift replaces gift.',
    parameters:{
      type:'object',additionalProperties:false,required:['gameId'],properties:{
        gameId:{type:'string'},sourceVersion:{type:'string'},brief:{type:'string',maxLength:500},
        ...branchSchema.properties,
      },
    },
    async execute({gameId,sourceVersion,brief='',chain,returnChain,span,gift,returnGift,color,motion,cue,fxDelay,cueDelay,actorDelay,cameraDelay,scope}) {
      const source=await gameService.getById(gameId);
      if(!source || !Object.hasOwn(resonanceEvents,source.genre)) return {ok:false,error:'请选择射击、平台跳跃或收集探险作品。'};
      if(sourceVersion!==undefined && sourceVersion!==source.updatedAt) return {ok:false,error:'原作已更新，请刷新后再保存分支。'};
      const patch=branchPatch(brief);
      for(const [key,value] of Object.entries({chain,returnChain,span,gift,returnGift,color,motion,cue,fxDelay,cueDelay,actorDelay,cameraDelay,scope})) if(value!==undefined) patch[key]=value;
      if(!Object.keys(patch).length) return {ok:false,error:'请说明要调整的动作、限时或奖励。'};
      const rule=branchRule(source,patch);
      const error=ruleProblem(source.genre,rule);
      if(error) return {ok:false,error};
      if(rule.scope && source.config?.resonance?.mode==='off') return {ok:false,error:'请选择有效的规则范围。'};
      if(!validScope(source.genre,rule.scope,source.config?.phaseRooms?.length)) return {ok:false,error:'请选择有效的规则范围。'};
      const actions=rule.chain.map(e=>events[e]).join(' → ');
      const revisit=rule.returnChain?.map(e=>events[e]).join(' → ') || actions;
      const title=source.name.slice(0,45)+' · '+resonanceFields.gift[rule.gift];
      const game=await gameService.create(campaignDraft(source,title,withCampaignRule(source.config,rule)));
      return {ok:true,gameId:game.id,game,
        summary:'《'+title+'》已另存为草稿。'+rule.span+' 秒内 '+actions+' → '+resonanceFields.gift[rule.gift]+' · '+resonanceFields.motion[rule.motion]+'。重访已点亮的关卡时，'+revisit+' → '+resonanceFields.gift[rule.returnGift]+'。',
        editorActions:[{type:'studio:select-game',payload:{gameId:game.id}},{type:'sidebar:refresh-list'}]};
    },
  };
}
