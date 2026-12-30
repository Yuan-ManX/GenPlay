import { createLane, createTrial, trialFrames, trialSteps, variants } from './trials.js';

// Only named gameplay actions cross the studio boundary. Never record key codes.
export function actionsFor(genre) {
  switch (genre) {
    case 'platformer': return ['left', 'right', 'jump'];
    case 'breakout': return ['left', 'right', 'launch'];
    case 'racing': return ['left', 'right'];
    case 'adventure':
    case 'shooter': return ['left', 'up', 'down', 'right', 'shoot'];
    default: return ['left', 'up', 'down', 'right'];
  }
}

export function encodeInput(actions, pressed) {
  return actions.reduce((mask, action, i) => pressed.has(action) ? mask | (1 << i) : mask, 0);
}

export function decodeInput(actions, mask) {
  const input = {};
  for (let i = 0; i < actions.length; i++) if (mask & (1 << i)) input[actions[i]] = true;
  return input;
}

export function validRecording(genre, tape) {
  const limit = 1 << actionsFor(genre).length;
  return Array.isArray(tape) && tape.length > 0 && tape.length <= trialFrames &&
    tape.every(mask => Number.isInteger(mask) && mask >= 0 && mask < limit) && tape.some(Boolean);
}

// Compare complete outcomes first. Equal results keep the gentlest change.
export function compareRuns(a, b) {
  const rank = { '通关':2, '进行中':1, '结束':0 };
  return rank[a.status] - rank[b.status] || a.score - b.score ||
    (a.status === '通关' ? b.frame - a.frame : a.frame - b.frame);
}

export function describeChange(run, base) {
  if (run.status !== base.status) {
    if (run.status === '通关') return '本局通关';
    if (base.status === '通关') return '未能通关';
    return run.status === '结束' ? '提前结束' : '仍在运行';
  }
  const score = run.score - base.score;
  if (score) return (score > 0 ? '多得 ' : '少得 ') + Math.abs(score) + ' 分';
  const frames = run.frame - base.frame;
  if (frames) return (frames > 0 ? '晚 ' : '早 ') + Math.abs(frames) + ' 帧' + run.status;
  return '终点结果相同';
}

export function replayTrial(game, seed, tape, steps, practice) {
  const actions = actionsFor(game.genre);
  const trial = createTrial(game, seed, steps, practice);
  for (const mask of tape) trial.record(decodeInput(actions, mask));
  return trial;
}

export const maxRounds = 3;

export function validRounds(genre, rounds) {
  if (!Array.isArray(rounds) || !rounds.length || rounds.length > maxRounds) return false;
  const seeds = new Set();
  for (const round of rounds) {
    if (!Number.isInteger(round?.seed) || round.seed < 0 || round.seed > 0xffffffff ||
        seeds.has(round.seed) || !validRecording(genre, round.tape)) return false;
    seeds.add(round.seed);
  }
  return true;
}

// Rank within each recording so one high-scoring run cannot dominate the rest.
// Among equally consistent settings, count how often each led its own side.
function chooseAdjustment(rounds, side) {
  let best;
  for (const amount of trialSteps) {
    const stats = { amount, improved:0, same:0, worse:0, leads:0 };
    for (const { base, options } of rounds) {
      const run = options[side][amount];
      const delta = compareRuns(run, base);
      stats[delta > 0 ? 'improved' : delta < 0 ? 'worse' : 'same']++;
      if (trialSteps.every(step => compareRuns(run, options[side][step]) >= 0)) stats.leads++;
    }
    if (!best || stats.worse < best.worse ||
        (stats.worse === best.worse && (stats.improved > best.improved ||
        (stats.improved === best.improved && stats.leads > best.leads)))) best = stats;
  }
  return best;
}

function measure(game, { seed, tape, practice }) {
  const actions = actionsFor(game.genre);
  const inputs = tape.map(mask => decodeInput(actions, mask));
  function run(option) {
    const lane = createLane(game.genre, {...option,practice}, seed);
    for (const input of inputs) lane.step(input);
    const report = lane.report();
    if (!Number.isFinite(report.score)) throw new Error('得分异常，请先检查游戏配置');
    return report;
  }
  const base = run(variants(game)[0]);
  if (base.frame !== tape.length) throw new Error('原版已提前结束，请重新录制');
  const options = { low:{}, high:{} };
  for (const amount of trialSteps) {
    const [, low, high] = variants(game, { low:amount, high:amount });
    options.low[amount] = run(low);
    options.high[amount] = run(high);
  }
  return { base, options };
}

export function evolveRounds(game, recordings) {
  if (!validRounds(game.genre, recordings)) throw new Error('请使用不同种子录制一至三局有效操作');
  const measurements = recordings.map(round => measure(game, round));
  const low = chooseAdjustment(measurements, 'low');
  const high = chooseAdjustment(measurements, 'high');
  const steps = { low:low.amount, high:high.amount };
  const rounds = recordings.map(({ seed, tape, practice }) => {
    const trial = replayTrial(game, seed, tape, steps, practice);
    const results = trial.results();
    const better = results.slice(1).filter(r => compareRuns(r, results[0]) > 0).map(r => r.key);
    return { seed, results, divergence:trial.divergence, better,
      frames:tape.length, activeFrames:tape.filter(Boolean).length };
  });
  // Keep the current run at the top level for existing single-run clients.
  return { ...rounds.at(-1), rounds, steps, stability:{ low, high }, candidates:trialSteps.length * 2 };
}

// Reproduce a single proposed move without changing the creator's recording.
// Frames in the report are 1-based. Movement replaces conflicting directions,
// while jump, launch and shoot leave the recorded movement intact.
export function tryMove(genre, tape, move) {
  const actions = actionsFor(genre);
  const bit = 1 << actions.indexOf(move.action);
  const axis = ['left','right'].includes(move.action) ? ['left','right']
    : ['up','down'].includes(move.action) ? ['up','down'] : [];
  const clear = encodeInput(actions, new Set(genre === 'snake' ? actions : axis));
  return tape.map((mask, index) =>
    index >= move.frame - 1 && index < move.frame - 1 + move.duration ? (mask & ~clear) | bit : mask);
}
