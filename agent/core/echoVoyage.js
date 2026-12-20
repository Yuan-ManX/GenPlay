import { actionsFor, decodeInput } from '../../web/src/gameplay/evolution.js';
import { weaveConfig, weaveNote } from '../../web/src/gameplay/weave.js';
import { probeVoyage } from './probeVoyage.js';

// One note per time window. Direction shapes the melody, sustained
// actions add accents, and changes of input set the pace of the whole chapter.
function compose(actions, tape, outcome) {
  const count = Math.max(3, Math.min(12, Math.round(tape.length / 36)));
  const bars = Array.from({ length:count }, () => ({ lift:0, ticks:0, accents:0 }));
  let changes = 0, accents = 0, active = 0;
  for (const [i,mask] of tape.entries()) {
    const keys = decodeInput(actions,mask);
    const bar = bars[Math.floor(i * count / tape.length)];
    if (i && mask !== tape[i-1]) changes++;
    if (mask) active++;
    if (keys.jump || keys.shoot || keys.launch) {
      bar.accents++;
      accents++;
    }
    bar.lift += (keys.right ? 2 : 0) - (keys.left ? 2 : 0) + (keys.up ? 3 : 0) - (keys.down ? 3 : 0);
    bar.ticks++;
  }
  const route = bars.map(({lift,ticks,accents},i) => {
    const pitch = [2,3,2,4,3,1,2,0][i % 8] + Math.round(lift / ticks) + Number(accents > 0);
    return [10 + i * 80 / (count - 1), 82 - 10 * pitch];
  });
  const tempo = Math.round((72 + 32 * active / tape.length + 360 * changes / tape.length) / 4) * 4;
  const spec = weaveConfig({
    route, tempo, goal:'path',
    motion:accents ? 'burst' : changes >= count ? 'orbit' : 'ripple',
    voice:accents ? 'bell' : changes >= count ? 'reed' : 'bass',
    sky:outcome.status === '结束' ? 'dusk' : outcome.score > 0 ? 'iris' : 'tide',
    rules:[
      {when:'light',then:outcome.status === '结束' ? 'shield' : outcome.score > 0 ? 'score' : 'slow'},
      {when:changes >= count ? 'dash' : 'beat',then:accents ? 'clear' : 'shield'},
    ],
  });
  return { spec, changes };
}

// The companion and its label occupy the same spot in every chapter. Keep
// enough clearance to tap each note on the 640 × 400 playfield.
function clearCompanion(route) {
  for (const point of route) {
    if (Math.abs(point[0]-50) < 8) point[1] = Math.max(42,point[1]);
  }
}

// Keep only a playable score and short observations. The original recording
// and its simulated alternative never become part of a game or chat message.
export function echoVoyage(genre, recordings, report) {
  if (recordings.some(r => r.tape.length < 60)) return null;
  const actions = actionsFor(genre);
  const tracks = recordings.map(({tape},i) => {
    const base = report.rounds[i].results[0];
    const {spec,changes} = compose(actions,tape,base);
    return { spec, caption:'第 ' + (i+1) + ' 局 · ' + base.score + ' 分 · ' + changes + ' 次操作变化' };
  });
  const config = { weave:tracks[0].spec, voyage:tracks.slice(1).map(({spec},i) => ({
    spec, parent:i, gate:'win', title:'第' + (i+2) + '局潮汐', line:'你上一次的节奏，在这里变成了星光。',
  })) };
  const {move} = report.advice;
  tracks.forEach(({spec}) => clearCompanion(spec.route));
  let retuned = false;
  if (move) {
    const original = tracks[move.index].spec;
    const note = Math.floor((move.frame - 1) * original.route.length / recordings[move.index].tape.length);
    const spec = weaveConfig({ ...original, sky:original.sky === 'iris' ? 'dusk' : 'iris',
      voice:original.voice === 'reed' ? 'bell' : 'reed', motion:'orbit',
      rules:[{when:'light',then:'shield'},{when:'dash',then:'clear'}] });
    config.voyage.push({ parent:move.index, gate:'signal', title:'一招之差',
      line:'转折藏在第' + (note+1) + '颗星，冲刺能驱散暗星。', spec });
    // If a direct crossing collected the beacon by accident, move the middle
    // phrase below it. Retest both routes against the actual game engine.
    if (!probeVoyage(config,move.index,false).reached) {
      for (const point of original.route) if (Math.abs(point[0]-50) <= 22) point[1] = Math.max(52,point[1]);
      retuned = true;
    }
    spec.route = original.route.map(point => [...point]);
    const [x,y] = original.route[note];
    const nearCenter = Math.abs(x-50) < 8;
    const step = nearCenter ? 20 : 30;
    const up = move.action !== 'left' && move.action !== 'down';
    const roomAbove = y - step >= (nearCenter ? 42 : 15);
    spec.route[note][1] = y + (roomAbove && (up || y + step > 82) ? -step : step);
    tracks.push({spec, note, caption:'第 ' + (move.index+1) + ' 局 · 第 ' + move.frame + ' 帧 → 第 ' +
      (note+1) + ' 颗星 · ' + weaveNote(y) + ' → ' + weaveNote(spec.route[note][1])});
  }
  const checks = tracks.flatMap((_,index) => [
    probeVoyage(config,index,false),
    ...(index === move?.index ? [probeVoyage(config,index,true)] : []),
  ]);
  const brief = '回声航路 · ' + recordings.length + ' 局实玩织成 ' + tracks.length + ' 章。' +
    (recordings.length > 1 ? '普通归港进入下一局。' : '') +
    (move ? '第 ' + (move.index+1) + ' 局先碰白色信标再归港，可进入「一招之差」。' : '');
  const summary = brief + '自动试航 ' + checks.filter(c=>c.reached).length + '/' + checks.length + ' 条路线按预期归港。';
  return { config, summary, brief, retuned, checks, tracks:tracks.map(({spec,...info}) => info) };
}
