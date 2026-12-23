// Runs on device in the studio and in the playtest worker. No world id is
// supplied, so trial memory is isolated from real saves and discarded afterwards.
import engine, { weaveConfig } from '../../web/src/gameplay/weave.js';
import { evolveChapter } from '../../web/src/gameplay/chapterEvolution.js';

export function* rehearsalFrames(config, dashInterval = 60) {
  const rounds = [];
  let previous;
  for (let i=0; i<2; i++) {
    const state = engine.init({width:640,height:400},config,undefined,previous);
    const triggered = new Set();
    const unlocked = new Set();
    state.onRule = rule => {
      triggered.add(rule);
      if (rule.requires) unlocked.add(rule.requires);
    };
    for (let frame=0; frame<1800 && !state.over; frame++) {
      const target = state.lights.find(light=>!light.lit);
      if (target) engine.onPointer(state,target.x,target.y);
      engine.update(state,{shoot:frame % dashInterval === 0});
      yield state;
    }
    rounds.push({
      chapter:state.chapter, won:!!state.won, frames:state.frame, hits:state.events.hit,
      earned:state.over ? state.pendingMarks : [], unlocked:[...unlocked],
      fired:triggered.size, total:state.spec.rules.length, sky:state.sky,
    });
    if (!state.over) break;
    previous = state;
  }
  return rounds;
}

export function rehearseWorld(config, dashInterval) {
  const playback = rehearsalFrames(config,dashInterval);
  let step;
  do { step = playback.next(); } while (!step.done);
  return step.value;
}

// Each candidate has a
// first-visit action and a different consequence when the player returns.
function mutations(spec, sample) {
  const n = sample.length;
  const hits = sample.reduce((sum,r)=>sum+r.hits,0);
  const dashes = sample.reduce((sum,r)=>sum+r.dashes,0);
  const stride = Math.max(1,Math.min(3,Math.round(dashes/n)));
  const lift = Math.min(12,Math.round(4*hits/n));
  const stars = spec.route;
  return [
    {key:'pearl', greeting:'让月珠护航。',title:'月潮湾', line:'点亮星点留下月珠。重访时，星光会护航。',
      spec:weaveConfig({...spec,goal:'open',sky:'tide',voice:'bass',motion:'ripple',
        tempo:spec.tempo-12-lift,route:stars.map(([x,y])=>[x,48+(y-48)*.68]),
        rules:[
          {when:'light',then:'slow',remember:'pearl',voice:'reed',motion:'ripple'},
          {when:'light',then:'shield',requires:'pearl',voice:'bell',motion:'orbit',sky:'iris'},
        ]})},
    {key:'ember', greeting:'冲刺唤醒余烬。',title:'余烬航道', line:'冲刺留下余烬。重访时，冲刺后点亮星点清场。',
      spec:weaveConfig({...spec,goal:'path',sky:'iris',voice:'reed',motion:'burst',tempo:spec.tempo+stride*5,
        route:stars.map(([x,y],i)=>[x,y+(i%2 ? 1 : -1)*stride*3]),
        rules:[
          {when:'dash',then:'pull',remember:'ember',voice:'bass',motion:'burst'},
          {when:'light',after:'dash',then:'clear',requires:'ember',sky:'dusk',voice:'bell',motion:'burst'},
        ]})},
    {key:'leaf', greeting:'追上青叶的节奏。',title:'回旋林', line:'点亮星点留下青叶。重访时，连续点亮可加分。',
      spec:weaveConfig({...spec,goal:'open',sky:'dusk',voice:'bell',motion:'orbit',
        route:stars.map(([x,y])=>[x,97-y]),tempo:spec.tempo-lift,
        rules:[
          {when:'light',then:'pull',remember:'leaf',voice:'reed',motion:'orbit'},
          {when:'light',after:'light',then:'score',requires:'leaf',voice:'bass',motion:'ripple',sky:'tide'},
        ]})},
  ];
}

export function directChapters(chapters,run,pinned=[]) {
  const base = evolveChapter(chapters,run,pinned);
  if (!base) return null;
  const {chapter,history} = base;
  const interval = Math.max(50,Math.min(180,Math.round(run.frames/Math.max(1,run.dashes))));
  const preferred = !run.won || history.filter(r=>!r.won).length>history.length/2 ? 'pearl'
    : history.reduce((n,r)=>n+r.dashes,0)>=history.length*2 ? 'ember' : 'leaf';
  const rank = (a,b)=>b.wins-a.wins || Number(b.unlocked)-Number(a.unlocked) ||
    a.hits-b.hits || Number(b.key===preferred)-Number(a.key===preferred) || a.distance-b.distance;
  const evaluate = ({key,title,line,greeting,spec})=>{
    // Revisit the candidate on its own, independent of the map's return exits.
    const rounds = rehearseWorld({weave:spec},interval);
    const wins = rounds.filter(r=>r.won).length;
    const hits = rounds.reduce((n,r)=>n+r.hits,0);
    const unlocked = rounds.some(r=>r.unlocked.includes(key));
    const distance = Math.abs(rounds[0].frames-run.frames);
    return {key,greeting,chapter:{...chapter,title,line,spec},rounds,wins,hits,unlocked,distance};
  };
  // Vary spacing and pitch range together. A tighter path can open a
  // two-beat combo that the long path missed. Keep one result per family.
  const options = mutations(chapter.spec,history).map(candidate=>{
    const {spec} = candidate;
    return [1,.72,1.24].map(scale=>evaluate({...candidate,spec:weaveConfig({...spec,
      route:spec.route.map(([x,y])=>[x,48+(y-48)*scale]),
    })})).sort(rank)[0];
  }).sort(rank);
  return {options,full:base.full,sample:base.sample,interval};
}
