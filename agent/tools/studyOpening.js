import { openingProfiles } from '../../shared/opening.js';
import { simulate } from './playTest.js';

export function studyOpeningTool({gameService,memory}) {
  return {
    name:'study_opening', requiresReview:true,
    description:'Read-only opening simulation for shooter, platformer, adventure, racing, breakout or snake. Three policies per seed, 60 frames/sec. Compare first interaction, losses and validation on a second seed with 4 frames of input delay. Set requireReplay for requests about recorded play. Finish with a report.',
    parameters:{type:'object',required:['gameId'],additionalProperties:false,properties:{
      requireReplay:{type:'boolean'},gameId:{type:'string'},seed:{type:'integer',minimum:0,maximum:0xffffffff},
    }},
    async execute({gameId,seed=42,sessionId,requireReplay=false,signal,onProgress}) {
      const game=await gameService.getById(gameId);
      if (!game || !Object.hasOwn(openingProfiles,game.genre)) {
        return {ok:false,error:'开局调优支持射击、平台跳跃、冒险、赛车、打砖块和贪吃蛇。'};
      }
      const {genre,config,updatedAt}=game;
      const recorded=memory?.getOpening?.(sessionId,gameId,updatedAt);
      if (requireReplay && !recorded) return {ok:false,error:'当前版本还没有实玩数据，请先录一局。'};
      const opening=await simulate({compare:true,opening:true,genre,config,seed,recorded},signal,onProgress);
      if (recorded && recorded.id!==memory.getOpening(sessionId,gameId,updatedAt)?.id) {
        return {ok:false,error:'录制已更新，请重新查看回放。'};
      }
      let summary=opening.choice ? '两轮模拟均有改善，尚未修改作品。' : '两轮模拟未确认稳定改善，保留当前参数。';
      if (opening.replay) summary=opening.choice ? '实玩回放和模拟复测均有改善，尚未修改作品。'
        : '没有方案同时通过实玩与模拟，保留原值。';
      return {ok:true,gameId,readOnly:true,opening,replayId:recorded?.id,sourceVersion:updatedAt ?? null,summary};
    },
  };
}
