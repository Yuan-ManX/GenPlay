import { runRooms } from '../../web/src/gameplay/roomRun.js';
import { probeResonance } from '../core/resonanceProbe.js';
import { rehearseWorld } from '../core/worldDirector.js';
import { probeVoyage } from '../core/probeVoyage.js';
// Only this short-lived worker uses a virtual clock and seeded randomness.
import { parentPort, workerData } from 'node:worker_threads';
import { weaveChapters } from '../../web/src/gameplay/weave.js';
import { getEngine } from '../../web/src/gameplay/registry.js';

const { genre, config, seed, duration } = workerData;
let frame = 0;
// Keep pointer targets independent from randomness consumed by the game.
let pointerSeed = (seed ^ 0xdefaced) >>> 0;
function pointer(limit) {
  pointerSeed = (Math.imul(pointerSeed,1664525) + 1013904223) >>> 0;
  return Math.floor(pointerSeed / 4294967296 * limit);
}
let randomState = seed;
Math.random = () => {
  randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
  return randomState / 4294967296;
};
performance.now = () => frame * 1000 / 60;
Date.now = () => seed + Math.floor(performance.now());

const engine = getEngine(genre);
const state = engine.init({ width: 640, height: 400 }, config);
// Observe only the main run. Separate route probes have their own clocks.
const rules = new Map();
if (genre === 'weave') {
  for (const rule of state.spec.rules) {
    rules.set(rule,{...rule,hits:0,firstFrame:null});
  }
  state.onRule = (rule,at) => {
    const row = rules.get(rule);
    row.hits++;
    row.firstFrame ??= at;
  };
}
const events = [{ frame, type: 'init', genre }];
const issues = [];
const directions = ['right', 'down', 'left', 'up'];
const actions = new Set(Object.values(engine.keys || {}));
let score = state.score ?? 0;
let firstScoreFrame = null;
let outcome = 'running';
while (frame < Math.round(duration * 60)) {
  frame++;
  const dir = directions[Math.floor((frame - 1) / 24) % 4];
  const input = { [dir]: true };
  for (const key of ['shoot', 'launch', 'attack', 'jump', 'confirm', 'next', 'start']) {
    if (actions.has(key)) input[key] = key === 'shoot' || frame % 30 === 1;
  }
  // Dashing needs a release between presses. Holding shoot only fires once.
  if (genre === 'weave') input.shoot = frame % 60 === 1;
  if (frame % 24 === 1) events.push({ frame, type: 'input', direction: dir });
  if (engine.onPointer && frame % 45 === 0) {
    const x = pointer(640), y = pointer(400);
    engine.onPointer(state,x,y,false);
    events.push({frame,type:'pointer',x,y});
  }
  engine.update(state, input);
  if ([state.score, state.player?.x, state.player?.y, state.player?.hp]
    .some(n => typeof n === 'number' && !Number.isFinite(n))) {
    issues.push('检测到非有限数值，请检查得分、玩家位置或生命值');
    outcome = 'invalid';
    break;
  }
  if (state.score !== undefined && state.score !== score) {
    if (state.score > score) firstScoreFrame ??= frame;
    score = state.score;
    events.push({ frame, type: 'score', score });
  }
  if (state.won || state.solved || state.winner === 'player') outcome = 'won';
  else if (state.over) outcome = 'over';
  if (outcome !== 'running') break;
}
if (outcome === 'over' && frame < 60) issues.push('固定输入下不足一秒就结束，请检查出生点和初始难度');
events.push({ frame, type: outcome });
const voyage = [];
if (genre === 'weave' && config.voyage?.length) {
  const chapters = weaveChapters(config);
  if (!chapters) {
    issues.push('检查章节关系，存在无效分支');
    outcome = 'invalid';
  } else {
    chapters.forEach((chapter,index) => {
      voyage.push(probeVoyage(config,index,false));
      if (chapters.some(c => c.parent === index && c.gate === 'signal')) voyage.push(probeVoyage(config,index,true));
    });
    for (const v of voyage) {
      if (!v.reached) issues.push(v.title + (v.seekSignal ? ' · 信标' : ' · 直航') + '未按预期归港，请手动试演');
    }
  }
}
const testMemory = genre === 'weave' && outcome !== 'invalid' &&
  state.chapters.some(c=>c.spec.rules.some(r=>r.remember || r.requires));
parentPort.postMessage({
  ...(state.phaseRooms ? {guide:runRooms(config)} : {}),
  ...(state.companion ? {companion:{counts:state.companion.counts,first:state.companion.first}} : {}),
  ...(state.relay?.rule ? {resonance:{...probeResonance(genre,config,seed,{scope:state.relay.rule.scope}),chain:state.relay.rule.chain,returnChain:state.relay.rule.returnChain,hits:state.relay.clears,stages:state.relay.lit}} : {}),
  ...(testMemory ? {returnTrial:rehearseWorld(config)} : {}),
  ...(rules.size ? {ruleHits:[...rules.values()]} : {}),
  ...(voyage.length ? { voyage } : {}),
  genre, seed, duration, firstScoreFrame, frames: frame, outcome, hint: engine.hint, score,
  deaths: outcome === 'over' ? 1 : 0, issues, events: events.slice(-50), eventCount: events.length,
});
