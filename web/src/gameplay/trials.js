import { getEngine } from './registry.js';

// Change one physical quantity per run. Each lane owns its clock and random sequence.
const profiles = {
  shooter:    ['player', 'speed', 4.6, '移速', '精细走位', '迅捷闪避'],
  adventure:  ['coin', 'speed', 1.2, '水晶移速', '悠然收集', '极速接取'],
  platformer: ['player', 'jumpForce', 11, '起跳力度', '低跳', '高跳'],
  racing:     ['obstacle', 'speed', 3.2, '障碍速度', '巡航', '疾驰'],
  breakout:   ['ball', 'speed', 4, '球速', '慢弧线', '快反弹'],
  snake:      ['snake', 'speed', 8, '每秒步数', '从容转向', '极速穿行'],
};
export const supportsTrial = genre => Object.hasOwn(profiles, genre);
export const trialFrames = 600;
export const trialSeed = 42;

export const trialSteps = [10, 20, 30, 40];
export function variants(game, steps = { low:30, high:30 }) {
  if (!supportsTrial(game.genre)) throw new Error('一局三变支持射击、冒险、平台跳跃、赛车、打砖块和贪吃蛇');
  if (!trialSteps.includes(steps?.low) || !trialSteps.includes(steps?.high)) throw new Error('无效的调节幅度');
  const [group, field, fallback, label, low, high] = profiles[game.genre];
  const config = game.config || {};
  const base = config[group]?.[field] ?? fallback;
  if (!Number.isFinite(base) || base < 0.01 || base > 1000) throw new Error(label + '超出可比较范围');
  return [100, 100 - steps.low, 100 + steps.high].map((percent, i) => {
    const value = i === 0 ? base : Number((base * percent / 100).toPrecision(4));
    return {
      key: ['base', 'low', 'high'][i], title: ['原版', low, high][i], label, value,
      config: i === 0 ? config : { ...config, [group]: { ...config[group], [field]: value } },
    };
  });
}

export function demoInput(genre, index) {
  const interval = genre === 'snake' ? 60 : genre === 'adventure' ? 80 : 24;
  const phase = Math.floor(index / interval) % 4;
  if (genre === 'platformer') return { right: true, jump: index % 54 === 4 };
  if (genre === 'breakout') return { launch: index === 0, left: phase === 1, right: phase === 3 };
  if (genre === 'racing') return { left: index % 52 === 0, right: index % 52 === 26 };
  return { [['right', 'down', 'left', 'up'][phase]]: true, shoot: genre === 'shooter' };
}

export function createLane(genre, variant, seed) {
  let randomState = seed >>> 0;
  let frame = 0;
  const engine = {
    ...getEngine(genre),
    random() {
      randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
      return randomState / 4294967296;
    },
    now: () => frame * 1000 / 60,
  };
  // A rehearsal starts from exactly the stages lit in its first pass.
  // Leave the id unset so playback never accesses the player's world.
  const previous=variant.beacons?.length ? {relay:{genre,memory:{runs:1,beacons:variant.beacons,paths:variant.paths,history:[]}}} : undefined;
  const state = engine.init({ width: 640, height: 400, practice:variant.practice }, variant.config,undefined,previous);
  return {
    state,
    step(input) {
      if (state.over || state.won) return;
      frame++;
      engine.update(state, input);
    },
    draw(ctx, tr) {
      ctx.save();
      engine.render(state, ctx, tr);
      ctx.restore();
    },
    report() {
      return {
        key: variant.key, title: variant.title, label: variant.label, value: variant.value,
        score: state.score, frame, status: state.won ? '通关' : state.over ? '结束' : '进行中',
      };
    },
  };
}

// The tape stores gameplay actions only. Seeking rebuilds the three worlds from
// the same seed and replays the prefix, so no full-frame snapshots are needed.
export function createTrial(game, seed = trialSeed, steps, practice) {
  return createTimeline(game,seed,variants(game,steps),practice);
}

export function createTimeline(game,seed,options,practice) {
  const reset = () => options.map(v => createLane(game.genre, {...v,practice}, seed));
  let lanes = reset();
  let frame = 0;
  const tape = [];
  let divergence = null;
  function step(input) {
    lanes.forEach(lane => lane.step(input));
    frame++;
    const original = lanes[0].state;
    if (divergence == null && lanes.some(({ state }) =>
      state.score !== original.score || state.over !== original.over || state.won !== original.won)) {
      divergence = frame;
    }
  }
  return {
    get frame() { return frame; },
    get length() { return tape.length; },
    get divergence() { return divergence; },
    get ended() { return frame >= trialFrames || lanes.every(l => l.state.over || l.state.won); },
    record(input) {
      if (this.ended) return;
      tape.length = frame;
      tape.push({ ...input });
      step(input);
    },
    seek(target) {
      const end = Math.max(0, Math.min(tape.length, Math.floor(target)));
      if (end < frame) {
        lanes = reset();
        frame = 0;
        divergence = null;
      }
      while (frame < end) step(tape[frame]);
    },
    snapshot(index) { return structuredClone(lanes[index].state); },
    draw(contexts, tr, overlay) {
      lanes.forEach((lane, i) => {
        lane.draw(contexts[i], tr);
        overlay?.(contexts[i],lane.state,i,frame);
      });
    },
    results() { return lanes.map(lane => lane.report()); },
  };
}
