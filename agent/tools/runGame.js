import { testSnapshot } from './playTest.js';

export function runGameTool({ gameService }) {
  return {
    name:'run_game',
    description:'运行当前版本的引擎试玩，记录实际帧数、结果和耗时。',
    parameters:{ type:'object', required:['gameId'], properties:{ gameId:{type:'string'} } },
    execute: ({gameId}) => runSavedGame(gameService,gameId),
  };
}

function configurationIssues(game) {
  const issues = [];
  if (!game.genre) issues.push('Missing genre');
  if (!game.scripts) issues.push('Missing executable logic scripts');
  if (game.genre === 'tower' && !game.config?.path?.points?.length) issues.push('Tower defense missing path points');
  if (game.genre === 'deckbuilder' && !game.config?.cards?.length) issues.push('Deckbuilder missing card definitions');
  if (game.genre === 'auto_battler' && !game.config?.units?.length) issues.push('Auto battler missing unit pool');
  if (game.genre === 'visual_novel' && !game.config?.characters?.length) issues.push('Visual novel missing character roster');
  return issues;
}

export async function runSavedGame(gameService,gameId) {
  const game = await gameService?.getById(gameId);
  if (!game) return {ok:false,error:'没有找到作品。'};
  const start = performance.now();
  const report = await testSnapshot(game,3,42);
  const durationMs = Math.round((performance.now()-start)*10)/10;
  const issues = [...configurationIssues(game), ...(report.issues || [])];
  if (report.error) issues.push(report.error);
  const {frames,score,status,seed} = report;
  const result = {
    gameId, status:issues.length ? 'warning' : 'ok', durationMs, issues, frames, score, seed,
    logs:['引擎启动 · ' + game.name, report.error || (frames + ' 帧 · ' + status + ' · 得分 ' + score)],
  };
  if (!report.ok) return {...report,result};
  const conflict = {ok:false,error:'试玩期间作品已更新，请在最新版本重新运行。',conflict:true};
  const current = await gameService.getById(gameId);
  if (!current || game.updatedAt !== current.updatedAt) return conflict;
  const saved = await gameService.update(gameId,{lastRun:result,runCount:(current.runCount || 0)+1},game.updatedAt);
  if (!saved) return conflict;
  return {...report,result,version:saved.updatedAt,summary:'《' + game.name + '》' + report.summary};
}
