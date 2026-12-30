import { createLane, variants } from '../../web/src/gameplay/trials.js';
import { actionsFor, compareRuns, decodeInput, describeChange, tryMove } from '../../web/src/gameplay/evolution.js';

const moves = {
  left:'向左', right:'向右', up:'向上', down:'向下', jump:'跳跃', shoot:'射击', launch:'发球',
};
const nextTest = {
  shooter:'下一局试试边横移边射击，观察第一发命中时的位置。',
  adventure:'下一局试试先站在金币落点下方，再横移避开敌人。',
  platformer:'下一局试试在平台边缘起跳，观察落点。',
  racing:'下一局试试在第一道障碍前换道，再回到中间。',
  snake:'下一局试试提前一格转弯，观察能否避开墙。',
  breakout:'下一局试试发球后把球拍移向落点，让球碰到拍面边缘。',
};

function branchAdvice({ rounds, results, stability }) {
  const ranked = results.slice(1).map(r => ({ ...r, ...stability[r.key] }))
    .sort((a,b) => a.worse - b.worse || b.improved - a.improved);
  const [best, other] = ranked;
  const tied = best.worse === other.worse && best.improved === other.improved;
  if (rounds.length < 2) return { pick:null, text:'只有一局记录，先保留原版。换个走位再录一局。' };
  if (best.worse > 0) return { pick:null, text:'两个分支都出现过退步，先保留原版。' };
  if (!best.improved) return { pick:null, text:'还没有分支能在改善表现的同时避免退步，先保留原版。' };
  if (tied) return { pick:null, text:'两条路线各改善 ' + best.improved + ' 局，均无退步。可以按手感选择。' };
  return {
    pick:best.key,
    text:'建议把「' + best.title + '」另存为草稿（' + best.label + ' ' + best.value + '）。' +
      rounds.length + ' 局中改善 ' + best.improved + ' 局，持平 ' + best.same + ' 局，没有退步。',
  };
}

// Search only the recorded time window. Compare the original with itself,
// using one changed action and the very same seed, clock and parameters.
function findMove(game, recordings, rounds) {
  const original = variants(game)[0];
  const actions = actionsFor(game.genre);
  const frames = Array.from({length:1 << actions.length}, (_,mask) => decodeInput(actions,mask));
  const order = rounds.map((round,index) => ({ index, base:round.results[0], round }))
    .sort((a,b) => Number(b.base.status === '结束') - Number(a.base.status === '结束'));
  for (const {index,base,round} of order) {
    if (base.status === '通关') continue;
    const { tape, seed } = recordings[index];
    const pivot = base.status === '结束' ? base.frame : round.divergence || tape.length;
    const starts = new Set([Math.max(1,pivot - 18),Math.max(1,pivot - 48),Math.max(1,pivot - 90),1]);
    let best;
    for (const frame of starts) {
      for (const action of actions) {
        const single = ['jump','launch'].includes(action) || ['racing','snake'].includes(game.genre);
        const duration = Math.min(single ? 1 : 12, tape.length - frame + 1);
        const move = { index, action, frame, duration };
        const changed = tryMove(game.genre,tape,move);
        if (!changed.some((mask,i) => mask !== tape[i])) continue;
        const lane = createLane(game.genre, {...original,practice:recordings[index].practice}, seed);
        for (const mask of changed) lane.step(frames[mask]);
        const after = lane.report();
        if (!Number.isFinite(after.score) || compareRuns(after,best?.after || base) <= 0) continue;
        best = { ...move, after };
      }
    }
    if (best) {
      let effect = '比原版' + describeChange(best.after,base);
      if (best.after.status === '通关') effect = '改后在第 ' + best.after.frame + ' 帧通关';
      else if (base.status === '结束' && best.after.status === '进行中') {
        effect = '原来在第 ' + base.frame + ' 帧结束，改后到录制终点仍在运行';
      }
      const length = best.duration === 1 ? '一次' : ' ' + best.duration + ' 帧';
      return { ...best, text:'第 ' + (index+1) + ' 局，从第 ' + best.frame + ' 帧' +
        moves[best.action] + length + '。' + effect + '。' };
    }
  }
  return null;
}

export function coachPlay(game, recordings, report) {
  const branch = branchAdvice(report);
  const move = findMove(game,recordings,report.rounds);
  const next = move?.text ?? ('这组操作里还没试出有效的单步改动。' + nextTest[game.genre]);
  return { ...branch, move, next };
}
