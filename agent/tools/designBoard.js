import { layoutChoices, paceSchema } from '../../shared/layoutPace.js';
import { boardSchema } from '../../shared/design.js';
import { boardNames, boardConfig, boardProblem, makeBoard } from '../../web/src/gameplay/board.js';
import { getTemplate } from '../templates/gameTemplates.js';
import { simulate } from './playTest.js';

export function designBoardTool({gameService,memory}) {
  return {
    name:'design_board',requiresReview:true,reviewEdit:true,reviewCreate:true,
    description:'Create a snake pond or breakout forge. Set fresh and genre to design a new board, fromReplay to improve the selected game, or supply a complete board. Solves two runs with real controls and waits for approval.',
    parameters:{type:'object',additionalProperties:false,properties:{
      gameId:{type:'string'},fresh:{type:'boolean'},fromReplay:{type:'boolean'},pace:paceSchema,genre:boardSchema.properties.kind,
      seed:{type:'integer',minimum:0,maximum:0xffffffff},board:boardSchema,
    }},
    async execute({gameId,genre,fresh=false,fromReplay=false,pace,seed,board,sessionId,signal,
      reviewedDesign,expectedVersion,onProgress}) {
      const source=fresh?null:await gameService.getById(gameId);
      const kind=fresh ? genre ?? board?.kind : source?.genre;
      if (!Object.hasOwn(boardNames,kind) || (genre && kind!==genre)) return {ok:false,error:'请选择贪吃蛇或打砖块作品。'};
      const version=source?.updatedAt ?? null;
      const current=()=>memory?.getReplay(sessionId,gameId,version);
      const group=fromReplay && source && current();
      if (fromReplay && !group?.boardStudy) return {ok:false,error:'当前版本还没有实玩数据，请先录一局。'};
      const choice=fromReplay && layoutChoices(group.boardStudy).find(v=>v.pace===(pace ?? 'recommended'));
      if ((fromReplay || pace) && !choice) return {ok:false,error:'这组实玩没有该节奏的方案。'};
      const existing=source?.config?.board;
      const layout=fromReplay ? choice.board : board ??
        (seed==null && existing?.kind===kind && !boardProblem(existing) ? existing : makeBoard(kind,seed));
      const error=boardProblem(layout);
      if (error || layout.kind!==kind) return {ok:false,correctable:true,error:error || '请选择贪吃蛇或打砖块作品。'};
      const template=getTemplate(kind);
      const config=boardConfig(source?.config ?? template.config,layout);
      const {proof}=await simulate({compare:true,boardCheck:true,genre:kind,config},signal,onProgress);
      if (!proof) return {ok:false,correctable:true,error:'试跑未找到两条通关路线，请调整布局。'};
      if(signal?.aborted) return {ok:false,error:'已停止。'};
      if (!reviewedDesign || !board || fromReplay) {
        if (fromReplay && group.id!==current()?.id) return {ok:false,error:'录制已更新，请重新查看回放。'};
        return {ok:true,readOnly:true,gameId:source?.id,sourceVersion:version,replayId:group?.id,
          boardDraft:{...choice,fresh,board:layout,runs:proof.runs.map(({seed,frames,score,collected})=>({seed,frames,score,collected}))},
          summary:'两次独立试跑均已通关，布局等待确认。'};
      }
      if (source && expectedVersion!==undefined && expectedVersion!==version) {
        return {ok:false,error:'计划或作品已更新，请核对后再试玩。'};
      }
      const name=kind==='snake'?'Lotus Gates':'Star Forge';
      const game=await gameService.create({
        name:source?source.name.slice(0,42)+' · '+name:name,genre:kind,config,
        platform:source?.platform ?? 'web',status:'draft',description:source?.description ?? '',
        scripts:source?.scripts ?? template.scripts,
        ...(source && {theme:source.theme,environment:source.environment,audio:source.audio,vfx:source.vfx}),
      });
      return {ok:true,game,gameId:game.id,proof,summary:'关卡已另存为独立作品。',
        editorActions:[{type:'studio:select-game',payload:{gameId:game.id}},{type:'sidebar:refresh-list'}]};
    },
  };
}
