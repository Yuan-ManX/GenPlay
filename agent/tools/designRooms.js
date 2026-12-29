import { arrangeRooms, roomDraft, roomFields, roomSetProblem, solveRoom, suggestTile } from '../../shared/phaseRooms.js';
import { simulate } from './playTest.js';

export function designRoomsTool({gameService}) {
  return {
    name:'design_rooms',requiresReview:true,reviewEdit:true,
    description:'Draft playable Phase Ruins in an adventure. Generate by seed and count, or supply rooms, each 5 rows of 9 tiles. @ spawn, > exit, * crystal (1–6), . floor, # stone, o switch, A amber gate, B tide gate. Start amber. Gates allow matching phase. Optional - | ! guards. Use replace for one existing room. View alone changes the camera. Set tunePatrols to true to try relocating one guard after a fatal replay. Wait for confirmation.',
    parameters:{type:'object',properties:{gameId:{type:'string'},...roomFields,tunePatrols:{type:'boolean'}},required:['gameId'],additionalProperties:false},
    async execute({gameId,reviewedDesign,expectedVersion,signal,onProgress,...args}) {
      const game=await gameService.getById(gameId);
      if (game?.genre!=='adventure') return {ok:false,error:'请选择收集探险作品。'};
      const rooms=arrangeRooms(game.config?.phaseRooms,args);
      if (!rooms) return {ok:false,correctable:true,error:args.replace!=null ? '请选择已有的房间编号。' : '请先创建双相遗迹。'};
      const error=roomSetProblem(rooms);
      if (error) {
        const index=rooms.findIndex(room=>solveRoom(room).error);
        const fix=index>=0 && suggestTile(rooms[index]);
        const repaired=fix && rooms.map((rows,i)=>i===index ? fix.rows : rows);
        if (!repaired || reviewedDesign || roomSetProblem(repaired)) return {ok:false,correctable:true,error};
        return {ok:false,correctable:true,error,
          tileFix:{room:index+1,row:Math.floor(fix.cell/9)+1,column:fix.cell%9+1,tile:fix.to},
          correction:{args:{gameId,...roomDraft(repaired,args,game.config)},version:game.updatedAt ?? null},
        };
      }
      const config={...game.config,phaseRooms:rooms};
      if (args.view?.sky==='flat') delete config.diorama;
      else if (args.view) config.diorama={...config.diorama,...args.view};
      const trial=await simulate({roomCheck:true,config,tunePatrols:!!args.tunePatrols && !reviewedDesign},signal,onProgress);
      const {guide,patrol}=trial;
      if (!guide || signal?.aborted) return {ok:false,error:'未能完成路线试演。'};
      if (!reviewedDesign || !args.rooms) {
        if (args.tunePatrols && !patrol && args.seed==null && args.count==null && args.replace==null) {
          return {ok:true,gameId,guide,readOnly:true,
            summary:guide.won?'原路线已通关，保留当前守卫。':'调动一名守卫未能通关，已保留原地图。'};
        }
        const draft=roomDraft(trial.rooms ?? rooms,{view:config.diorama ?? args.view});
        return {ok:true,gameId,guide,patrol,readOnly:true,roomDraft:draft,sourceVersion:game.updatedAt ?? null,
          summary:patrol?'已试调一名守卫并复测通关，请核对路线。':guide.won?'路线试演已通关，可修改地图或亲自试玩。':'地图可达，试演途中受阻，请检查守卫。'};
      }
      const updated=await gameService.update(gameId,{config},expectedVersion ?? game.updatedAt);
      if (!updated) return {ok:false,error:'作品版本已改变，请重新核对计划。'};
      return {ok:true,gameId,game:updated,guide,summary:'双相遗迹已保存。',
        editorActions:[{type:'studio:patch-config',gameId,payload:{
          after:updated.config,tab:'rooms',version:updated.updatedAt,changes:['双相遗迹'],
        }}]};
    },
  };
}
