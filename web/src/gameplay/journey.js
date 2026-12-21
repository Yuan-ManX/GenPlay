import { weaveConfig } from './weave.js';

// Keep only the recent shape and timing of an intentional movement. Nothing
// is persisted until a creator explicitly saves the resulting score.
export function createJourney() {
  const points = [];
  let frame = 0;
  function record(x, y, s) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || s.over || s.solved) return false;
    const px = Math.max(6, Math.min(94, Math.round(100 * x / (s.W || 640))));
    const py = Math.max(15, Math.min(82, Math.round(100 * y / (s.H || 400))));
    const last = points.at(-1);
    if (last && Math.hypot(last.x - px, last.y - py) < 6) return false;
    points.push({ x: px, y: py, frame });
    if (points.length > 48) points.shift();
    return true;
  }
  return {
    tap(s, x, y) { return record(x, y, s); },
    step(s, input) {
      frame++;
      if (!Object.keys(input).length || frame - (points.at(-1)?.frame ?? -10) < 10) return false;
      if (s.cell && s.body?.length) {
        const head = s.body[0];
        return record((head.x + .5) * s.cell, (head.y + .5) * s.cell, s);
      }
      const p = s.player || s.paddle;
      if (!p) return false;
      return record(p.x - (s.camX || 0) + (p.w || 0)/2, p.y + (p.h || 0)/2, s);
    },
    snapshot() {
      const count = points.length;
      if (count < 3) return { count };
      // Favor bends over collinear samples. Preserve the start and end.
      const route = points.map(p => [p.x, p.y]);
      const vector = i => [route[i][0]-route[i-1][0], route[i][1]-route[i-1][1]];
      while (route.length > 12) {
        let remove = 1, min = Infinity;
        for (let i=1; i<route.length-1; i++) {
          const [a,b] = vector(i), [c,d] = vector(i+1);
          const loss = Math.hypot(a,b) + Math.hypot(c,d) - Math.hypot(a+c,b+d);
          if (loss < min) { min = loss; remove = i; }
        }
        route.splice(remove, 1);
      }
      let turns = 0;
      for (let i=1; i<route.length-1; i++) {
        const [a,b] = vector(i), [c,d] = vector(i+1);
        if (a*c + b*d <= 0) turns++;
      }
      const gap = (points.at(-1).frame - points[0].frame) / (count-1);
      const tempo = Math.round(3600 / Math.max(1, gap) / 5) * 5;
      const spec = weaveConfig({
        route, tempo, goal: turns >= 2 ? 'open' : 'path',
        rules: [
          turns >= 2 ? { when:'light', then:'pull' } : { when:'light', then:'score' },
          tempo >= 120 ? { when:'dash', then:'shield' } : { when:'beat', then:'slow' },
        ],
      });
      return { count, turns, route:spec.route, tempo:spec.tempo, rules:spec.rules, goal:spec.goal };
    },
  };
}
