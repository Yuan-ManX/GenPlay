// A score is both a map and a sequence of notes. This module also runs in
// exported HTML, so the rule interpreter has no network or DOM dependencies.
export const weaveSkies = {
  tide: ['潮汐', '#061932', '#125466', '#75ffdf', '#ffbd89'],
  dusk: ['晚霞', '#231436', '#883957', '#ffc486', '#acf4ff'],
  iris: ['鸢尾', '#100f37', '#3b3182', '#bea4ff', '#ffea91'],
};
export const weaveMotion = { ripple: '涟漪', burst: '星芒', orbit: '环绕' };
export const weaveGoals = { path: '依序点亮', open: '自由采集', survive: '守住 20 秒' };
export const weaveTriggers = { light: '点亮星点', beat: '每四拍', dash: '冲刺时', hit: '受到撞击' };
export const weaveEffects = { shield: '获得护盾', slow: '减速暗星', score: '加 5 分', pull: '吸引星点', clear: '清空暗星' };
export const weaveMarks = { ember:'余烬', pearl:'月珠', leaf:'青叶' };
export const weaveVoices = { bell: '风铃', reed: '芦笛', bass: '低音' };
const weavePath = [[16,60],[27,29],[39,48],[51,73],[63,38],[74,21],[84,54],[92,32]];
export const weaveNotes = ['C4','D4','E4','G4','A4','C5','D5','E5'];
const weaveDefaults = [{ when: 'light', then: 'slow' }, { when: 'dash', then: 'pull' }];
const weaveLimit = (n, min, max) => Math.max(min, Math.min(max, n));
const weaveChoice = (options, v, fallback) => typeof v === 'string' && Object.hasOwn(options, v) ? v : fallback;

export function weaveConfig(input = {}) {
  const data = input || {};
  const route = Array.isArray(data.route) ? data.route.slice(0, 12).filter(p =>
    Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) : [];
  const rules = Array.isArray(data.rules) ? data.rules.slice(0, 5).filter(r =>
    r && weaveChoice(weaveTriggers, r.when) && weaveChoice(weaveEffects, r.then)) : weaveDefaults;
  return {
    motion: weaveChoice(weaveMotion, data.motion, 'ripple'),
    sky: weaveChoice(weaveSkies, data.sky, 'tide'),
    goal: weaveChoice(weaveGoals, data.goal, 'path'),
    voice: weaveChoice(weaveVoices, data.voice, 'bell'),
    tempo: weaveLimit(Math.round(Number(data.tempo) || 100), 60, 160),
    route: (route.length >= 3 ? route : weavePath).map(([x,y]) =>
      [weaveLimit(Math.round(x), 6, 94), weaveLimit(Math.round(y), 15, 82)]),
    rules: rules.map(({ when, then, every, voice, motion, after, remember, requires, sky }) => ({
      when, then,
      ...(weaveChoice(weaveTriggers,after) ? {after} : {}),
      ...(weaveChoice(weaveMarks,remember) ? {remember} : {}),
      ...(weaveChoice(weaveMarks,requires) ? {requires} : {}),
      ...(weaveChoice(weaveSkies,sky) ? {sky} : {}),
      ...(Number.isInteger(every) && every > 1 && every <= 8 ? {every} : {}),
      ...(weaveChoice(weaveVoices,voice) ? {voice} : {}),
      ...(weaveChoice(weaveMotion,motion) ? {motion} : {}),
    })),
  };
}

export const weaveGates = { win: '普通归港', signal: '信标归港', loss: '遇险' };
export const weaveMaxBranches = 8;

// Chapter 0 is the original score. Each chapter points to an earlier parent,
// so a saved voyage cannot contain cycles or unreachable subtrees.
export function weaveChapters(config = {}) {
  const chapters = [{ title:'出发港', parent:-1, spec:weaveConfig(config.weave) }];
  const list = config.voyage;
  if (list == null) return chapters;
  if (!Array.isArray(list) || list.length > weaveMaxBranches) return null;
  for (const node of list) {
    if (!node || !Number.isInteger(node.parent) || node.parent < 0 || node.parent >= chapters.length ||
        !weaveChoice(weaveGates,node.gate) || chapters.some(c => c.parent === node.parent && c.gate === node.gate) ||
        !node.spec || typeof node.spec !== 'object' || Array.isArray(node.spec)) return null;
    const title = typeof node.title === 'string' && node.title.trim() ? node.title.trim() : weaveGates[node.gate];
    chapters.push({ parent:node.parent, gate:node.gate, title:Array.from(title).slice(0,12).join(''),
      line:typeof node.line === 'string' ? Array.from(node.line.trim()).slice(0,22).join('') : '',
      spec:weaveConfig(node.spec) });
  }
  return chapters;
}

export function weaveDestination(chapters, current, won, signal) {
  const find = gate => chapters.findIndex(c => c.parent === current && c.gate === gate);
  const special = won && signal ? find('signal') : -1;
  if (special >= 0) return special;
  const next = find(won ? 'win' : 'loss');
  return next >= 0 ? next : won ? 0 : current;
}

export function weaveBranch(source, parent, gate) {
  const { route, tempo } = source;
  const variants = {
    win: {
      title:'逆潮峡', line:'逆流而上，沿着倒放的旋律回到渡口。',
      spec:{ sky:'dusk', goal:'path', motion:'burst', tempo:tempo+15,
        route:route.slice().reverse().map(([x,y]) => [100-x,y]) },
    },
    signal: {
      title:'回声群岛', line:'你的信号唤醒了群岛，去收集散落的回声吧。',
      spec:{ sky:'iris', goal:'open', voice:'reed', motion:'orbit',
        route:route.map(([x,y]) => [x,97-y]), rules:[{when:'light',then:'pull'},{when:'beat',then:'score'}] },
    },
    loss: {
      title:'避风湾', line:'风浪暂歇，守住二十秒就能重新出航。',
      spec:{ sky:'tide', goal:'survive', voice:'bass', tempo:tempo-25,
        route:route.slice(0,5), rules:[{when:'light',then:'shield'},{when:'beat',then:'slow'}] },
    },
  };
  const { title,line,spec } = variants[gate];
  return { title, line, gate, parent, spec:weaveConfig({ ...source, ...spec }) };
}

export function weaveNote(y) {
  return weaveNotes[weaveLimit(Math.round((82 - y) / 10), 0, 7)];
}

export function weaveMemory(id) {
  try {
    const v = id && JSON.parse(localStorage.getItem('genplay:weave:' + id));
    if (v && Number.isSafeInteger(v.runs) && Number.isSafeInteger(v.wins) && v.wins >= 0 && v.wins <= v.runs) {
      const marks = Object.keys(weaveMarks).filter(k=>Array.isArray(v.marks) && v.marks.includes(k));
      return { ...(marks.length ? {marks} : {}), runs: v.runs, wins: v.wins, rescued: !!v.rescued, lastWin: !!v.lastWin,
        ...(Number.isInteger(v.chapter) && v.chapter >= 0 && v.chapter <= weaveMaxBranches ? { chapter:v.chapter } : {}) };
    }
  } catch { /* Storage is optional in standalone files. */ }
  return { runs: 0, wins: 0, rescued: false, lastWin: false };
}

function weaveEnd(s, won) {
  s.over = true;
  s.won = s.solved = won;
  const m = s.memory;
  // A mark is earned only at the end of a run. Unlocks apply on the next start.
  if (s.pendingMarks.length) m.marks = [...(m.marks || []),...s.pendingMarks];
  m.runs++;
  if (won) m.wins++;
  m.lastWin = won;
  m.rescued ||= s.rescued;
  s.line = won ? (m.rescued ? '小灯已归港。下次出航，我为你撑起护盾。' : '航路已亮。下次试着接回白色的小灯。')
    : '我记下了这次风浪。下次，暗星会晚一点来。';
  if (won && m.wins === 3) s.line = '第三次归港！灯塔亮了，以后每八拍驱散暗星。';
  if (s.chapters.length > 1) {
    m.chapter = weaveDestination(s.chapters,s.chapter,won,s.signal);
    s.nextTitle = s.chapters[m.chapter].title;
    const result = !won ? '遇险' : s.signal ? '信标归港' : '普通归港';
    s.line = result + ' · 下一站「' + s.nextTitle + '」';
  }
  if (s.worldId) {
    try { localStorage.setItem('genplay:weave:' + s.worldId, JSON.stringify(m)); }
    catch { s.saveFailed = true; }
  }
}

function weaveFire(s, trigger) {
  const count = ++s.events[trigger];
  for (const rule of s.spec.rules) {
    if (rule.when !== trigger || count % (rule.every || 1)) continue;
    if (rule.requires && !s.memory.marks?.includes(rule.requires)) continue;
    if (rule.after && !(s.frame - s.lastEvent[rule.after] <= 7200 / s.spec.tempo)) continue;
    if (rule.remember && !s.memory.marks?.includes(rule.remember) && !s.pendingMarks.includes(rule.remember)) {
      s.pendingMarks.push(rule.remember);
    }
    if (rule.sky) s.sky = rule.sky;
    s.onRule?.(rule,s.frame);
    if (rule.motion) s.rings.push({x:s.player.x,y:s.player.y,at:s.frame,motion:rule.motion});
    if (rule.voice) {
      const index = trigger === 'light' ? s.count - 1 : s.beat;
      s.sounds.push({note:s.lights[index % s.lights.length].note,voice:rule.voice});
    }
    if (rule.then === 'shield') s.shield = 140;
    if (rule.then === 'slow') s.slow = 120;
    if (rule.then === 'pull') s.pull = 100;
    if (rule.then === 'clear') s.hazards = [];
    if (rule.then === 'score') s.score += 5;
    s.flash = weaveTriggers[trigger] + ' · ' + weaveEffects[rule.then];
    s.flashUntil = s.frame + 64;
  }
  // Update last so a repeated trigger needs two distinct events.
  s.lastEvent[trigger] = s.frame;
}

function weaveDistance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

export default {
  keys: { ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right',
    w:'up', a:'left', s:'down', d:'right', ' ':'shoot', Enter:'shoot' },
  hint: '点击星点自动前往 · 方向键移动 · 空格冲刺 · 靠近白色小灯救援',
  init(canvas, config = {}, worldId, previous, startChapter = 0) {
    const chapters = weaveChapters(config) || weaveChapters({ weave:config.weave });
    const memory = previous?.over && previous.worldId === worldId ? { ...previous.memory } : weaveMemory(worldId);
    const start = !worldId && Number.isInteger(startChapter) && chapters[startChapter] ? startChapter : 0;
    const chapter = chapters[memory.chapter] ? memory.chapter : start;
    const { spec, title, line } = chapters[chapter];
    const beacon = chapters.some(c => c.parent === chapter && c.gate === 'signal');
    const W = canvas.width, H = canvas.height;
    const rescued = memory.rescued;
    return {
      lastEvent:{}, pendingMarks:[], sky:spec.sky,
      chapters, chapter, title, beacon, signal:false, events:{light:0,beat:0,hit:0,dash:0},
      W, H, spec, worldId, memory, rescued, frame: 0, score: 0, over: false, started: false,
      player: { x: W * 0.06, y: H * 0.46, hp: 3 },
      friend: { x: W * 0.5, y: H * 0.28 }, target: null,
      lights: spec.route.map(([x,y]) => ({ x: W*x/100, y: H*y/100, note: weaveNote(y), lit: false })),
      count: 0, hazards: [], trail: [], rings: [], shield: rescued ? 180 : 0, slow: 0, pull: 0,
      invuln: 0, cooldown: 0, dash: 0, beat: 0, sounds: [],
      line: line || (beacon ? '触碰白色信标再归港，可以抵达另一座岛。'
        : !memory.runs ? '我是小灯。点亮星点，带我回家吧。'
        : !memory.lastWin ? '上次风太急。这一程，我替你挡住第一阵风。'
        : memory.wins >= 3 ? '灯塔会每八拍驱散暗星。跟着光走吧！'
        : rescued ? '又见面了！带上我的护盾再出发吧。' : '你点亮了航路，这一次能带我一起走吗？'),
    };
  },
  onPointer(s, x, y) {
    if (!s.over && Number.isFinite(x) && Number.isFinite(y)) s.target = { x, y };
  },
  update(s, input) {
    if (s.over) return;
    const p = s.player;
    let dx = Number(!!input.right) - Number(!!input.left);
    let dy = Number(!!input.down) - Number(!!input.up);
    if (dx || dy) s.target = null;
    if (!s.started && !s.target && !dx && !dy && !input.shoot) return;
    s.started = true;
    s.frame++;
    for (const k of ['shield','slow','pull','invuln','cooldown','dash']) if (s[k]) s[k]--;
    if (s.target) { dx = s.target.x - p.x; dy = s.target.y - p.y; }
    if (input.shoot && !s.held && !s.cooldown) {
      s.cooldown = 50; s.dash = 10;
      weaveFire(s, 'dash');
    }
    s.held = input.shoot;
    const distance = Math.hypot(dx,dy);
    const speed = s.dash ? 9 : 3.8;
    if (distance > 0) {
      const k = (s.target ? Math.min(speed, distance) : speed) / distance;
      p.x = weaveLimit(p.x + dx*k, 12, s.W-12);
      p.y = weaveLimit(p.y + dy*k, 48, s.H-58);
    }
    if (s.target && distance <= speed) s.target = null;
    s.trail.push({ x: p.x, y: p.y });
    if (s.trail.length > 20) s.trail.shift();
    if (s.beacon && !s.signal && weaveDistance(p,s.friend) < 26) {
      s.signal = true;
      s.sounds.push({ note:'E5' });
      s.line = '信标已亮！归港后前往新航路。';
    }
    if (!s.rescued && weaveDistance(p,s.friend) < 26) {
      s.rescued = true; s.shield = 180; s.score += 25;
      if (!s.signal) s.line = '谢谢你！我会记得这次救援。';
    }
    const beat = Math.floor(s.frame * s.spec.tempo / 3600);
    if (beat !== s.beat) {
      s.beat = beat;
      if (beat % 4 === 0) weaveFire(s, 'beat');
      if (beat % 2 === 0 && (beat > 4 || !s.memory.runs || s.memory.lastWin)) {
        const y = 65 + (beat * 71 + s.memory.wins * 43) % 252;
        s.hazards.push({ x: s.W + 12, y, vy: (p.y - y) / 240 });
      }
      if (s.memory.wins >= 3 && beat % 8 === 0) {
        s.hazards = [];
        s.flash = '灯塔 · 驱散暗星';
        s.flashUntil = s.frame + 64;
      }
      s.sounds.push({ note: s.lights[(beat - 1) % s.lights.length].note, soft: true });
    }
    for (const [i, light] of s.lights.entries()) {
      if (light.lit || (s.spec.goal === 'path' && i !== s.count)) continue;
      const d = weaveDistance(p,light);
      if (s.pull && d < 125) { light.x += (p.x-light.x)*0.08; light.y += (p.y-light.y)*0.08; }
      if (d > 23) continue;
      light.lit = true; s.count++; s.score += 10;
      s.sounds.push({ note: light.note });
      s.rings.push({ x: light.x, y: light.y, at: s.frame });
      weaveFire(s,'light');
    }
    s.sounds = s.sounds.slice(-12);
    s.rings = s.rings.filter(r => s.frame-r.at < 33);
    for (const h of s.hazards) {
      const k = s.slow ? 0.35 : 1;
      h.x -= 2.65*k; h.y += h.vy*k;
      if (weaveDistance(h,p) < 19 && !s.invuln && !s.dash) {
        h.x = -50;
        if (!s.shield && !p.invincible) { p.hp--; weaveFire(s,'hit'); }
        s.invuln = 55;
      }
    }
    s.hazards = s.hazards.filter(h => h.x > -20);
    if (p.hp <= 0) weaveEnd(s,false);
    else if (s.spec.goal === 'survive' ? s.frame >= 1200 : s.count === s.lights.length) weaveEnd(s,true);
  },
  audio(s, runtime) {
    for (const sound of s.sounds.splice(0)) runtime.playNote(sound.note, sound.voice || s.spec.voice, sound.soft);
  },
  render(s, ctx, tr = value=>value) {
    const { W, H, player: p, frame, memory } = s;
    const [,night,horizon,mint,gold] = weaveSkies[s.sky || s.spec.sky];
    const circle = (x,y,r,color,outline = false) => {
      ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
      if (outline) { ctx.strokeStyle = color; ctx.stroke(); }
      else { ctx.fillStyle = color; ctx.fill(); }
    };
    const text = (v,x,y,size=14,color='#fff',align='left',maxWidth=W) => {
      ctx.font = '600 '+size+'px system-ui'; ctx.textAlign = align;
      ctx.fillStyle = color; ctx.fillText(v,x,y,maxWidth);
    };
    const sky = ctx.createLinearGradient(0,0,0,H);
    sky.addColorStop(0,night); sky.addColorStop(.73,horizon); sky.addColorStop(1,night);
    ctx.fillStyle = sky; ctx.fillRect(0,0,W,H);
    for (let i=0;i<88;i++) circle(i*337%W,(i*i*127)%H,0.6+(i%4)*.28,'#ffffff55');
    for (let i=0;i<Math.min(12,memory.wins);i++) circle(18+i*13,44,3,gold);
    if (memory.marks?.length) text(memory.marks.map(k=>tr(weaveMarks[k])).join(' · '),W-16,45,12,gold,'right');
    if (memory.wins >= 3) {
      ctx.fillStyle = night;
      ctx.fillRect(W-88,255,18,76);
      ctx.fillRect(W-92,257,26,6);
      circle(W-79,251,6,gold);
      circle(W-79,251,14+Math.sin(frame/18)*5,gold+'55',true);
    }
    for (let layer=0;layer<3;layer++) {
      ctx.beginPath(); ctx.moveTo(0,H);
      for (let x=0;x<=W;x+=5) ctx.lineTo(x,H-97+layer*21+Math.sin(x/49+frame/75+layer)*12+Math.cos(x/22-layer)*5);
      ctx.lineTo(W,H); ctx.fillStyle=night+'77'; ctx.fill();
    }
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const l of s.lights) ctx.lineTo(l.x,l.y);
    ctx.setLineDash([4,7]); ctx.strokeStyle=mint+'80'; ctx.stroke(); ctx.setLineDash([]);
    s.lights.forEach((l,i) => {
      const active = !l.lit && (s.spec.goal !== 'path' || i === s.count);
      const c = l.lit ? mint : active ? gold : '#b8c8dd';
      if (active) circle(l.x,l.y,18+Math.sin(frame/10)*3,c+'90',true);
      circle(l.x,l.y,12,c);
      text(l.lit?'✓':i+1,l.x,l.y+4,12,night,'center');
    });
    for (const r of s.rings) {
      const age = frame - r.at;
      ctx.globalAlpha = 1 - age/33;
      const motion = r.motion || s.spec.motion;
      if (motion === 'ripple') circle(r.x,r.y,14+age*1.4,gold,true);
      else for (let i=0; i<8; i++) {
        const orbit = motion === 'orbit';
        const angle = i*Math.PI/4 + (orbit ? age*.12 : 0);
        const radius = orbit ? 30 : 12 + age*1.7;
        circle(r.x+Math.cos(angle)*radius, r.y+Math.sin(angle)*radius, 4, gold);
      }
      ctx.globalAlpha = 1;
    }
    for (const h of s.hazards) {
      circle(h.x,h.y,13,'#ff587933'); circle(h.x,h.y,9,'#390e39'); circle(h.x,h.y,9,'#ff6588',true);
      circle(h.x-3,h.y,2,'#ff6588');
    }
    const friend = s.rescued ? s.trail[0] || p : s.friend;
    const fx=friend.x+(s.rescued?17:0), fy=friend.y+Math.sin(frame/15)*4;
    circle(fx,fy,16,'#ffffff25'); circle(fx,fy,8,'#fff'); circle(fx-3,fy,1.5,night); circle(fx+3,fy,1.5,night);
    if (s.beacon && !s.signal) {
      circle(s.friend.x,s.friend.y,18+Math.sin(frame/13)*3,'#fff',true);
      text(tr('信标'),s.friend.x,s.friend.y-25,13,'#fff','center');
    } else if (!s.rescued) text(tr('小灯'),fx,fy-17,12,'#fff','center');
    s.trail.forEach((v,i)=>circle(v.x,v.y,1+i*.26,mint+'60'));
    if (s.shield) circle(p.x,p.y,19,mint,true);
    circle(p.x,p.y,11,s.invuln ? gold : mint); circle(p.x,p.y,5,night);
    text('♥'.repeat(Math.max(0,p.hp)),15,26,17,'#ff93aa');
    const chapterLabel = s.chapters.length > 1 ? (s.chapter ? s.title : tr(s.title)) + ' · ' : '';
    text(chapterLabel+tr(weaveGoals[s.spec.goal])+'   '+(s.spec.goal==='survive'?Math.ceil((1200-frame)/60)+' s':s.count+' / '+s.lights.length),W/2,26,15,'#fff','center',W-212);
    text(tr(s.over ? (s.won?'归港成功':'航行结束') : s.signal ? '信标已亮' : s.cooldown ? '冲刺冷却中' : '冲刺就绪'),W-16,26,13,mint,'right');
    ctx.fillStyle=night; ctx.fillRect(0,H-46,W,46);
    let line = s.line;
    if (s.flashUntil>frame && !s.over) line = s.flash.split(' · ').map(part=>tr(part)).join(' · ');
    else if (s.over && s.nextTitle) {
      const gate = !s.won ? 'loss' : s.signal ? 'signal' : 'win';
      line = tr(weaveGates[gate])+' · '+tr('下一站')+' '+(memory.chapter ? s.nextTitle : tr(s.nextTitle));
    } else if (s.over || s.line!==s.chapters[s.chapter].line) line = tr(s.line);
    if (s.over && s.pendingMarks.length) line += ' · '+tr('留下印记')+' '+s.pendingMarks.map(k=>tr(weaveMarks[k])).join(' / ');
    if (s.saveFailed) line = tr('本机存储不可用');
    text(tr('小灯')+'  /  '+line,16,H-18,15,'#fff','left',W-175);
    text(tr('航行')+' '+memory.runs+' · '+tr('归港次数')+' '+memory.wins,W-14,H-18,13,gold,'right');
  },
};
