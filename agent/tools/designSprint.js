import { layoutChoices, paceSchema } from '../../shared/layoutPace.js';
import { getTemplate } from '../templates/gameTemplates.js';
import { trackSchema } from '../../shared/sprintDesign.js';
import { generateSprint, sprintConfig, validSprint } from '../../web/src/gameplay/sprint.js';
import { simulate } from './playTest.js';

export function designSprintTool({gameService,memory}) {
  return {
    name:'design_sprint',requiresReview:true,reviewEdit:true,reviewCreate:true,
    description:'Draft a playable three-stage racing course. Set fresh for a new project, or fromReplay for a measured branch of the selected race. Supply either a seed or a full track. Three driving delays are tested. Wait for confirmation.',
    parameters:{type:'object',additionalProperties:false,properties:{
      gameId:{type:'string'},fresh:{type:'boolean'},fromReplay:{type:'boolean'},pace:paceSchema,
      seed:{type:'integer',minimum:0,maximum:0xffffffff},track:trackSchema,
    }},
    async execute({gameId,fresh=false,fromReplay=false,pace,seed,track,sessionId,reviewedDesign,expectedVersion,signal,onProgress}) {
      const source=fresh ? null : await gameService.getById(gameId);
      if (!fresh && source?.genre!=='racing') return {ok:false,error:'请选择赛车作品。'};
      const version=source?.updatedAt ?? null;
      if (reviewedDesign && source && expectedVersion!==undefined && expectedVersion!==version) {
        return {ok:false,error:'计划或作品已更新，请核对后再试玩。'};
      }
      const group=fromReplay && source && memory?.getReplay(sessionId,gameId,version);
      if (fromReplay && !group?.sprint) return {ok:false,error:'请先录制一局有效的三车道驾驶。'};
      const choice=fromReplay && layoutChoices(group.sprint).find(v=>v.pace===(pace ?? 'recommended'));
      if ((fromReplay || pace) && !choice) return {ok:false,error:'这组实玩没有该节奏的方案。'};
      const existing=source?.config?.sprint;
      const course=fromReplay ? choice.track : track ?? (seed==null && validSprint(existing)
        ? existing : generateSprint(seed ?? 4399));
      if (!validSprint(course)) return {ok:false,correctable:true,error:'每排需要一枚晶体和至少一辆对手车。'};
      const template=getTemplate('racing');
      const config=sprintConfig(source?.config ?? template.config,course);
      const {proof}=await simulate({compare:true,sprintCheck:true,config},signal,onProgress);
      if (signal?.aborted || proof?.perfect!==3) return {ok:false,error:'赛道未通过完整试跑。'};
      if (!reviewedDesign || !track || fromReplay) {
        if (fromReplay && group.id!==memory.getReplay(sessionId,gameId,version)?.id) {
          return {ok:false,error:'录制已更新，请重新查看回放。'};
        }
        return {ok:true,readOnly:true,gameId:source?.id,sourceVersion:version,replayId:group?.id,
          sprint:{...choice,fresh,track:course,proof},summary:'三组延迟试跑均收齐 18 枚晶体，赛道等待确认。'};
      }
      // A track is always its own draft. Never copy publication or save data.
      const game=await gameService.create({
        name:source ? source.name.slice(0,42)+' · Sprint' : 'Sunset Sprint',genre:'racing',
        platform:source?.platform ?? 'web',description:source?.description ?? '',status:'draft',
        config,scripts:source?.scripts ?? template.scripts,
        ...(source && {theme:source.theme,environment:source.environment,audio:source.audio,vfx:source.vfx}),
      });
      return {ok:true,game,gameId:game.id,proof,summary:'飞驰赛道已另存为独立作品。',
        editorActions:[{type:'studio:select-game',payload:{gameId:game.id}},{type:'sidebar:refresh-list'}]};
    },
  };
}
