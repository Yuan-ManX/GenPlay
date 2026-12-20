import engine from '../../web/src/gameplay/weave.js';

// Visit each chapter independently, with a second attempt for beacon routes.
// Use real pointer targets and collisions. A failed run is not proof of impossibility.
export function probeVoyage(config, index, seekSignal) {
  const sim = engine.init({ width:640, height:400 }, config, undefined, undefined, index);
  let steps = 0;
  while (!sim.over && steps < 1800) {
    const target = seekSignal && !sim.signal ? sim.friend : sim.lights.find(l => !l.lit);
    if (target) engine.onPointer(sim,target.x,target.y);
    engine.update(sim,{});
    steps++;
  }
  const reached = !!sim.won && (!sim.beacon || sim.signal === seekSignal);
  return { chapter:index, title:sim.title, seekSignal, frames:steps, reached,
    score:sim.score, destination:sim.nextTitle || null };
}
