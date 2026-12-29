import { setupPlayfield, bindGamePointer } from '../games/engine.js';
import { createAudioRuntime } from '../games/audio.js';
import { arcadeMessages } from '../games/arcadeMessages.js';
import { t, lang } from './locales.js';
import platformer from '../games/platformer.js';
import racing from '../games/racing.js';
import adventure from '../games/adventure.js';
import shooter from '../games/shooter.js';
import snake from '../games/snake.js';
import rhythm from '../games/rhythm.js';
import puzzle from '../games/puzzle.js';
import maze from '../games/maze.js';

const engines = {platformer,racing,adventure,shooter,snake,rhythm,puzzle,maze};
const dialog = document.querySelector('#player');
const canvas = dialog.querySelector('canvas');
const ctx = canvas.getContext('2d');
const pads = dialog.querySelector('#pads');
const overlay = dialog.querySelector('#resume');
const toggle = dialog.querySelector('#pause');
const [,neon] = document.querySelectorAll('.scene img');
const {width:W,height:H} = canvas;
const step = 1000 / 60;
let field, unbind;
const audio = createAudioRuntime();
function gameText(key) {
  if (key==='冲刺') return t('dash');
  if (key==='得分') return t('score');
  if (key==='重新开始') return t('restart');
  return arcadeMessages[key]?.[['en','ja','ko','es'].indexOf(lang)] ?? key;
}
let game, engine, state, race, frame, last, accumulated;
let scoreKey, best;
let input = {};
let taps = {};
let mode = 'closed';

const sprites = {
  cat: ['.w....w.','.wo..ow.','.wwwwww.','wwdwwdww','wwwppwww','.wwwwww.','oooroooo','.ww..ww.'],
  coin: ['..yyyy..','.yooooy.','yoyyyroy','yoyyyroy','yoyyyroy','yoyyyroy','.yooooy.','..yyyy..'],
  car: ['..rrrr..','.ryrryr.','.rddddr.','drrrrrrd','.rrrrrr.','drbbbbrd','drddddrd','.ryrryr.'],
};
const colors = {w:'#fff9ef',o:'#ff881d',d:'#141224',p:'#fc9195',r:'#ff4a57',y:'#ffea64',b:'#5feaff'};
function box(x,y,w,h,color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x),Math.round(y),w,h);
}
function sprite(id,x,y,size=4) {
  sprites[id].forEach((row,j) => {
    for (let i=0;i<row.length;i++) {
      if (row[i] !== '.') box(x+i*size,y+j*size,size,size,colors[row[i]]);
    }
  });
}
function label(value,x,y,size=20) {
  ctx.font = 'bold '+size+'px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(value,x,y);
}
function drawRace(s) {
  if (neon.naturalWidth) ctx.drawImage(neon,-257,0,916,H);
  box(0,0,W,H,'#090822ce');
  for (let i=0;i<s.lanes;i++) {
    if (i===s.lane) box(s.laneW*i,0,s.laneW,H,'#599eff24');
  }
  for (let i=1;i<s.lanes;i++) for (let y=-40;y<H;y+=40) box(s.laneW*i,y+s.scrollY,4,21,'#c9aaff99');
  box(0,0,6,H,'#ee46ab');
  box(W-6,0,6,H,'#43d9ff');
  s.obstacles.forEach(e=>{
    box(e.x-3,e.y+4,36,26,'#fb4f67');
    box(e.x,e.y+4,30,15,'#1c1434');
    box(e.x,e.y+9,30,5,'#ffcf75');
  });
  sprite('car',s.player.x,s.player.y,5);
}
function drawBoard(s) {
  if (game==='snake') {
    s.body.forEach(({x,y},i)=>box(x*s.cell,y*s.cell,s.cell-2,s.cell-2,i?'#44d9a0':'#fff2b6'));
    sprite('coin',s.food.x*s.cell,s.food.y*s.cell,2.5);
  } else if (game==='puzzle') {
    const pitch = s.cell+6;
    s.offX = (W-s.size*pitch)/2;
    s.grid.forEach((v,i)=>{
      if (!v) return;
      const from = s.anim?.from === i;
      const dest = from ? s.anim.to : i;
      const progress = from ? s.anim.t/8 : 0;
      const x = s.offX + (i%3 + (dest%3-i%3)*progress)*pitch;
      const y = s.offY + (Math.floor(i/3)+(Math.floor(dest/3)-Math.floor(i/3))*progress)*pitch;
      box(x,y,s.cell,s.cell,i+1===v?'#008d76':'#684eb8');
      label(v,x+s.cell/2,y+s.cell/2,32);
    });
  } else if (game==='maze') {
    const n=s.cellSize, ox=(W-s.cols*n)/2, oy=(H-s.rows*n)/2;
    s.cells.forEach((row,j)=>row.forEach((cell,i)=>{
      const x=ox+i*n, y=oy+j*n, wall='#bba2fd';
      if(cell.top) box(x,y,n+2,2,wall);
      if(cell.left) box(x,y,2,n+2,wall);
      if(cell.right) box(x+n,y,2,n+2,wall);
      if(cell.bottom) box(x,y+n,n+2,2,wall);
    }));
    label('★',ox+(s.goal.x+.5)*n,oy+(s.goal.y+.5)*n,27);
    sprite('cat',ox+s.player.x*n+5,oy+s.player.y*n+5,4);
  } else {
    for(let i=0;i<4;i++){
      box(i*s.laneW,0,s.laneW-3,H,s.laneFlash[i]?'#744f96':'#292545');
      label('DFJK'[i],(i+.5)*s.laneW,s.hitLine+35);
    }
    box(0,s.hitLine,W,3,'#ffb554');
    for(const note of s.notes) if(!note.hit&&!note.missed) box(note.lane*s.laneW+9,note.y-5,s.laneW-20,10,'#75ebff');
  }
}
function draw() {
  if (engine.resolution) return engine.render(state,ctx,gameText);
  box(0,0,W,H,'#17152c');
  if (game==='racing') drawRace(state);
  else drawBoard(state);
  const scoreX = game === 'snake' && (state.food.y < 3 && state.food.x < 7 ||
    state.body.some(p=>p.y<3 && p.x<7)) ? W-73 : 73;
  box(scoreX-65,8,130,34,'#080a15cf');
  label(t('score')+' '+state.score,scoreX,25,16);
}
function updateBest() {
  dialog.querySelector('#best').textContent = t('best')+' · '+(best ?? '—');
}
function show(status) {
  mode = status;
  input = {};
  taps = {};
  cancelAnimationFrame(frame);
  toggle.disabled = status !== 'running' && status !== 'resume';
  toggle.dataset.label = status === 'resume' ? 'resume' : 'pause';
  toggle.setAttribute('aria-label',t(toggle.dataset.label));
  toggle.hidden = status !== 'running';
  overlay.hidden = status === 'running';
  if (status === 'running') {
    if (engine.audio) audio.unlock();
    canvas.focus({preventScroll:true});
    last = performance.now();
    if (game==='snake') state.lastTime=last;
    accumulated = 0;
    frame = requestAnimationFrame(tick);
  } else {
    if (status==='restart' && (best===null || state.score>best)) {
      best = state.score;
      try { localStorage.setItem(scoreKey,String(best)); } catch { /* Optional local record */ }
      updateBest();
    }
    overlay.querySelector('img').hidden = status!=='ready';
    overlay.querySelector('.result').textContent = status==='restart'
      ? t(state.won||state.solved?'won':'over')+' · '+state.score : '';
    overlay.querySelector('.play-pill span').textContent = t(status);
    overlay.focus({preventScroll:true});
  }
}
function tick(time) {
  accumulated += Math.min(100,time-last);
  last = time;
  while (accumulated >= step) {
    // Keep short taps that begin and end between two animation frames.
    engine.update(state,{...input,...taps});
    taps = {};
    engine.audio?.(state,audio);
    accumulated -= step;
    if (state.over || state.won || state.solved) {
      draw();
      show('restart');
      return;
    }
  }
  draw();
  frame=requestAnimationFrame(tick);
}
function reset() {
  const config = {
    maze:{grid:{cols:11,rows:7,cellSize:42}},
    racing:{player:{lanes:race?.lanes ?? 3},obstacle:{speed:3.2*(race?.speed ?? 100)/100,spawnEvery:35}},
    rhythm:{track:{noteSpeed:2},song:{bpm:60}},
    shooter:{player:{hp:3}},
    platformer:{platform:{count:8}},
  };
  state=engine.init(field,config[game],engine.relayGenre ? 'demo-'+game : undefined);
  if (game==='racing') state.player.x=(state.lane+.5)*state.laneW-state.player.w/2;
  draw();
}
function press(key) {
  if (mode==='ready') start();
  if (mode!=='running') return;
  taps[key] = true;
  if (game!=='rhythm') input[key] = true;
}
export function pause() {
  if (mode==='running') show('resume');
}
function start() {
  if (mode==='restart') reset();
  show('running');
}
export function play(genre,title,id,settings) {
  game=genre;
  engine=engines[game];
  field=setupPlayfield(canvas,engine,engine.resolution ? undefined : {width:W,height:H});
  unbind?.();
  unbind=bindGamePointer(canvas,engine,(...args)=>{
    if(mode==='running') (engine.onScreenPointer ?? engine.onPointer)?.call(engine,state,...args);
  });
  race=settings;
  scoreKey='genplay.best.'+game+(game==='racing'?'.'+(race?.lanes??3)+'.'+(race?.speed??100):'');
  best=null;
  try {
    const value=localStorage.getItem(scoreKey);
    if (value!==null && Number.isFinite(Number(value))) best=Number(value);
  } catch { /* Storage unavailable */ }
  updateBest();
  overlay.querySelector('img').src='art/cover-'+id+'.webp';
  dialog.querySelector('h2').textContent=title;
  const hint=engine.resolution ? gameText(engine.hint) : t(game);
  dialog.querySelector('#hint').textContent=hint+(race?' · '+race.speed+'% · '+t('lanes')+' '+race.lanes:'');
  canvas.setAttribute('aria-label',title+' · '+hint);
  pads.replaceChildren();
  const controls={left:'←',up:'↑',down:'↓',right:'→',jump:t('jump'),shoot:engine.actionLabel ? gameText(engine.actionLabel) : t('shoot'),lane0:'D',lane1:'F',lane2:'J',lane3:'K'};
  const directions=['left','up','down','right'];
  const layout={racing:['left','right'],platformer:['left','right','jump'],puzzle:[],rhythm:['lane0','lane1','lane2','lane3'],adventure:[...directions,'shoot'],shooter:[...directions,'shoot']};
  for(const key of layout[game] || directions) {
    const button=document.createElement('button');
    button.textContent=controls[key];
    if (key==='shoot' || key==='jump') button.className='ability';
    button.onpointerdown=e=>{
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      press(key);
    };
    button.onlostpointercapture=()=>{ if (game!=='rhythm') input[key]=false; };
    pads.append(button);
  }
  reset();
  if (!dialog.open) dialog.showModal();
  show('ready');
}
toggle.onclick=pause;
overlay.onclick=start;
dialog.querySelector('#restart').onclick=()=>{reset();show('running');};
dialog.onclose=()=>{cancelAnimationFrame(frame);mode='closed';input={};};
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden) pause();});
dialog.addEventListener('keydown',e=>{
  if(e.key==='Escape'||e.metaKey||e.ctrlKey||e.altKey) return;
  if(e.target!==overlay && e.target!==canvas && ['Enter',' '].includes(e.key)) return;
  const key=engine.keys[e.key] || engine.keys[e.key.toLowerCase()];
  if(!key || ['restart','resume'].includes(mode)) return;
  e.preventDefault();
  if(e.repeat) return;
  press(key);
});
dialog.addEventListener('keyup',e=>{
  const key=engine.keys[e.key] || engine.keys[e.key.toLowerCase()];
  if(key&&game!=='rhythm') input[key]=false;
});
