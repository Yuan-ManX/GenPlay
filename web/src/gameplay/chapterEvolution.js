import { weaveConfig, weaveMaxBranches } from './weave.js';

// Studio-only. No pointer coordinates, key sequences, or chapter text in the journal.
function gatePath(chapters, index) {
  const path = [];
  while (index > 0) {
    const {gate,parent} = chapters[index];
    path.unshift(gate);
    index = parent;
  }
  return path.join('/');
}

export function summarizeSailing(s) {
  if (!s.worldId || !s.over || typeof s.won !== 'boolean' || !s.frame) return null;
  return {
    path:gatePath(s.chapters,s.chapter), round:s.memory.runs, won:s.won, signal:s.signal, rescued:s.rescued,
    lights:s.count, dashes:s.events.dash, hits:s.events.hit, frames:s.frame,
  };
}

const journalKey = id => 'genplay:sailings:' + id;
export function readSailings(game) {
  try {
    const saved = JSON.parse(localStorage.getItem(journalKey(game.id)));
    if (!Array.isArray(saved?.runs)) return [];
    return saved.runs.slice(-6).filter(r => r && typeof r.path === 'string' && ['round','lights','dashes','hits','frames']
      .every(k => Number.isSafeInteger(r[k]) && r[k] >= 0) && r.frames > 0 &&
      ['won','signal','rescued'].every(k=>typeof r[k] === 'boolean'));
  } catch { return []; }
}

export function writeSailings(game, runs) {
  try {
    if (runs.length) localStorage.setItem(journalKey(game.id), JSON.stringify({runs:runs.slice(-6)}));
    else localStorage.removeItem(journalKey(game.id));
    return true;
  } catch { return false; }
}

// A suggestion is a normal editable chapter. Occupied exits continue along
// their existing path, so no accepted chapter or downstream story is replaced.
export function evolveChapter(chapters, run, pinned = []) {
  // Editors can renumber nodes when deleting a sibling. Follow its gates.
  const index = chapters.findIndex((_,i)=>gatePath(chapters,i) === run.path);
  const source = chapters[index];
  if (!source || source.spec.route.length < 3) return null;
  const gate = !run.won ? 'loss' : run.signal ? 'signal' : 'win';
  let parent = index;
  for (;;) {
    const child = chapters.findIndex(c => c.parent === parent && c.gate === gate);
    if (child < 0) break;
    parent = child;
  }
  const sample = [...pinned.filter(r=>r.path === run.path && r.round < run.round)
    .sort((a,b)=>a.round-b.round),run].slice(-3);
  const losses = sample.filter(r=>!r.won).length;
  const shelter = !run.won || losses > sample.length / 2;
  const rush = !shelter && sample.reduce((n,r)=>n+r.dashes,0) >= sample.length * 2;
  const {route,tempo} = source.spec;
  const length = shelter ? Math.max(3,route.length - losses - run.hits) : route.length;
  const points = Array.from({length},(_,i)=>{
    const [x,y] = route[Math.round(i*(route.length-1)/(length-1))];
    if (shelter) return [x,48+(y-48)*.55];
    return [x, rush ? 48 + (i%2 ? 1 : -1)*(15+Math.abs(y-48)*.5) : 97-y];
  });
  const tone = shelter ? 'bass' : rush ? 'bell' : 'reed';
  const motion = shelter ? 'ripple' : rush ? 'burst' : 'orbit';
  const cadence = Math.max(2,Math.min(4,Math.round(run.lights/3)));
  const spec = weaveConfig({
    route:points, sky:shelter ? 'tide' : rush ? 'dusk' : 'iris', motion, voice:tone,
    goal:rush ? 'path' : 'open',
    tempo:tempo + (shelter ? -10 * losses : rush ? 10 : 0) - Math.min(3,run.hits)*3,
    rules:[
      shelter ? {when:'light',then:'shield',voice:'bell',motion:'orbit'}
        : rush ? {when:'dash',every:2,then:'clear',voice:'bass',motion:'burst'}
        : {when:'light',every:cadence,then:'pull',voice:'bell',motion:'orbit'},
      {when:'beat',then:shelter ? 'slow' : run.rescued ? 'shield' : 'score'},
    ],
  });
  const kind = shelter ? '静水湾' : rush ? '逐风峡' : '镜海';
  const line = shelter ? '点亮星星，护盾就会升起。' : rush ? '每两次冲刺，就能扫清风浪。' : '跟着倒影走，让星点向你靠拢。';
  return {chapter:{parent,gate,spec,title:kind,line}, sample:sample.length,history:sample,
    full:chapters.length > weaveMaxBranches};
}
