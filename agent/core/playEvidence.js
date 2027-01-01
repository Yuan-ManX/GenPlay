import { isDeepStrictEqual } from 'node:util';
import { checkGameplay } from '../tools/playTest.js';

const creations = new Set(['create_game','generate_game_template','remix_game','weave_world','forge_resonance','direct_campaign','design_landing','design_board','design_sprint','import_game']);
const edits = new Set(['edit_config_field','edit_game','tweak_params','rapid_iterate','balance_game',
  'design_rooms','animate_companion','configure_physics','save_game','update_basic_info']);

function metrics(report) {
  const { frames, score, status, outcome } = report;
  return { frames, score, status, outcome, firstScoreFrame:report.firstScoreFrame, issues:report.issues?.length || 0 };
}

// Remember simulation conditions, never a recording or a mutable game snapshot.
// The next comparison always runs both versions again with matching inputs.
function recentTrials(history) {
  const trials = new Map();
  for (const message of history) {
    if (message.role !== 'assistant' || !Array.isArray(message.meta?.trials)) continue;
    for (const item of message.meta.trials) {
      if (!item?.id || !Number.isSafeInteger(item.seed) || !Number.isFinite(item.duration)
        || item.duration < 1 || item.duration > 30) continue;
      trials.set(item.id,item);
    }
  }
  return trials;
}

// One baseline per work, captured before the first successful edit of a turn.
// A later edit invalidates only that work's previous verification.
export function playEvidence(history = []) {
  const previous = recentTrials(history);
  const trials = new Map();
  function conditions(id) {
    // Keep automatic baselines fixed for this entire message. An explicit
    // experiment becomes the default at the next message boundary.
    const {duration,seed} = previous.get(id) || {duration:3,seed:42};
    return {duration,seed};
  }
  const pending = new Map();
  const first = new Map();
  const checks = new Map();
  function record(tool, args, result, before) {
    if (!result.ok || result.readOnly) return;
    const game = result.game;
    const id = game?.id || result.gameId || args.gameId;
    if (!id) return;
    if (tool === 'delete_game') {
      trials.delete(id);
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
  async function tested(args, result, signal, remember, planned) {
    const id = result.gameId || args.gameId;
    const change = pending.get(id);
    if (!Number.isFinite(result.frames)) return;
    if (remember && result.ok && id) {
      trials.set(id,{id,seed:result.seed,duration:result.duration,...metrics(result)});
    }
    if (!change && !planned && !result.guide && !result.companion && !result.resonance && !result.ruleHits && !result.returnTrial) return;
    pending.delete(id);
    const check = { id, name:change?.name ?? planned?.name ?? id, seed:result.seed, duration:result.duration,
      after:metrics(result), summary:result.summary, issues:result.issues.slice(0,5) };
    if (change?.before && !signal?.aborted) {
      try {
        const base = await checkGameplay(change.before,result.duration,result.seed);
        check.before = metrics(base);
        check.summary += '。同一组输入下，得分 ' + base.score + ' → ' + result.score +
          '，持续 ' + base.frames + ' → ' + result.frames + ' 帧';
      } catch {
        check.summary += '。原版未完成试玩，无法比较';
      }
    }
    if (result.guide) check.guide=result.guide;
    if (result.companion) check.companion=result.companion;
    if (result.resonance) check.resonance = {...result.resonance,genre:result.genre,
      sourceVersion:result.version ?? result.resonance.sourceVersion};
    if (result.returnTrial) check.returnTrial = result.returnTrial;
    if (result.ruleHits) check.ruleHits = result.ruleHits;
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
  return { record, tested, failed, pending, checks, conditions, trials, previous };
}
