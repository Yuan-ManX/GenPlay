import { branchConfig } from '../../shared/branchReplay.js';
import { scopeStart } from '../../web/src/gameplay/practice.js';
import { simulate } from './playTest.js';
import { ruleProblem } from '../../shared/campaignDesign.js';

export function studyBranchTool({gameService,memory}) {
  return {
    name:'study_branch',requiresReview:true,
    description:'Draft a two-visit rule from recorded gameplay. Read only. Pick a measured option by number, or prefer a first-visit gift. Never invent a recording or edit the source.',
    parameters:{type:'object',required:['gameId'],additionalProperties:false,properties:{
      gameId:{type:'string'},option:{type:'integer',minimum:1,maximum:3},
      combine:{type:'boolean',description:'Use the independently verified combination of landing repairs and a rule when requested. Omit option and prefer.'},
      prefer:{type:'string',enum:['guard','charge','repair','passage','bonus']},
    }},
    async execute({gameId,sessionId,option,prefer,combine,signal,onProgress}) {
      const game=await gameService.getById(gameId);
      if (!game || !['shooter','platformer','adventure'].includes(game.genre)) {
        return {ok:false,error:'请选择射击、平台跳跃或收集探险作品。'};
      }
      const {genre,config,updatedAt}=game;
      const group=memory.getReplay(sessionId,gameId,updatedAt);
      if (!group?.branches?.length) return {ok:false,error:'请录下至少两个连续动作，再选择「用这局进化」。'};
      if(combine && (!group.combination || option || prefer)) return {ok:false,error:'这组回放没有可合并的方案。'};
      const index=combine ? group.combination.option-1 : option ? option-1 : prefer ? group.branches.findIndex(b=>b.rule.gift===prefer) : 0;
      const pick=combine ? group.combination.branch : group.branches[index];
      if (!pick || ruleProblem(genre,pick.rule) || !pick.trials.some(t=>t.returnFirst!=null)) {
        return {ok:false,error:'当前回放没有验证过这个分支。'};
      }
      onProgress?.({stage:'replays',completed:pick.trials.length,total:pick.trials.length});
      let seed=42;
      while (pick.trials.some(t=>t.seed===seed)) seed=(seed+1337)>>>0;
      const {scope}=pick.rule;
      const practice=scopeStart(genre,scope,pick.trials.find(t=>t.returnFirst!=null).practice);
      const scene={scope,practice};
      const simulation=await simulate({compare:true,branch:true,genre,seed,scene,
        config:branchConfig(config,pick.rule,pick.repairs)},signal);
      onProgress?.({stage:'validation',completed:1,total:1});
      if (group.id!==memory.getReplay(sessionId,gameId,updatedAt)?.id) {
        return {ok:false,error:'录制已更新，请重新查看回放。'};
      }
      return {ok:true,gameId,sourceVersion:updatedAt,replayId:group.id,readOnly:true,
        branch:{...pick,option:index+1,simulation},summary:'首访和重访均已用录制操作验证。执行计划将另存分支。'};
    },
  };
}
