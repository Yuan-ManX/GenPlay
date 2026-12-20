import { isDeepStrictEqual } from 'node:util';
import { checkGameplay } from '../tools/playTest.js';

const creations = new Set(['create_game','generate_game_template','remix_game','weave_world','import_game']);
const edits = new Set(['edit_config_field','edit_game','tweak_params','rapid_iterate','balance_game',
  'configure_physics','save_game','update_basic_info']);

function metrics(report) {
  const { frames, score, status, outcome } = report;
  return { frames, score, status, outcome, firstScoreFrame:report.firstScoreFrame, issues:report.issues?.length || 0 };
}

// One baseline per work, captured before the first successful edit of a turn.
// A later edit invalidates only that work's previous verification.
export function playEvidence() {
  const pending = new Map();
  const first = new Map();
  const checks = new Map();
  function record(tool, args, result, before) {
    if (!result.ok || result.readOnly) return;
    const game = result.game;
    const id = game?.id || result.gameId || args.gameId;
    if (!id) return;
    if (tool === 'delete_game') {
      pending.delete(id);
      checks.delete(id);
      return;
    }
    const created = creations.has(tool) || (tool === 'dispatch_crew' && result.applied);
    if (!created && !edits.has(tool) && !(tool === 'undo_redo' && result.restored)) return;
    if (before && game && before.genre === game.genre && isDeepStrictEqual(before.config,game.config)) return;
    if (!first.has(id)) first.set(id, !created && before?.id === id ? before : null);
    pending.set(id, { name:game?.name || before?.name || id, before:first.get(id) });
    checks.delete(id);
  }
  async function tested(args, result, signal) {
    const id = result.gameId || args.gameId;
    const change = pending.get(id);
    if (!change || !Number.isFinite(result.frames)) return;
    pending.delete(id);
    const check = { id, name:change.name, seed:result.seed, duration:result.duration,
      after:metrics(result), summary:result.summary, issues:result.issues.slice(0,5) };
    if (change.before && !signal?.aborted) {
      try {
        const base = await checkGameplay(change.before,result.duration,result.seed);
        check.before = metrics(base);
        check.summary += '。同一组输入下，得分 ' + base.score + ' → ' + result.score +
          '，持续 ' + base.frames + ' → ' + result.frames + ' 帧';
      } catch {
        check.summary += '。原版未完成试玩，无法比较';
      }
    }
    if (result.voyage) check.routes = { reached:result.voyage.filter(v=>v.reached).length,total:result.voyage.length };
    checks.set(id,check);
    result.summary = check.summary;
    result.verification = check;
    const action = result.editorActions?.find(a => a.type === 'studio:show-playtest');
    if (action) action.payload = { ...action.payload, verification:check };
  }
  function failed(id, error) {
    if (!pending.has(id)) return;
    checks.set(id,{ id, name:pending.get(id).name, summary:'试玩未完成', issues:[error || '无法获取试玩报告'] });
    pending.delete(id);
  }
  return { record, tested, failed, pending, checks };
}
