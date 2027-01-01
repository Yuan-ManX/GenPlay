// Campaign events are semantic. A chain never includes coordinates, key states,
// wall-clock times, chat content or player identifiers.
export const resonanceEvents = {
  shooter: {kill:'击破', graze:'擦弹', pulse:'脉冲', supply:'补给'},
  platformer: {jump:'起跳', gem:'宝石', stomp:'踩怪', flag:'旗点'},
  adventure: {dash:'冲刺', crystal:'水晶', stun:'击晕'},
};
export const resonanceGifts = {guard:'护盾',repair:'修复',charge:'潜能',bonus:'连锁得分',passage:'开路'};
export const resonanceMotions = {wave:'涟漪',star:'星芒',orbit:'环绕'};
export const resonanceCues = {onPickup:'拾取',onJump:'跳跃',onButton:'按键',silent:'静音'};
export const resonanceColors = {amber:'#ffad50',ice:'#63f5ff',rose:'#ff81ac',jade:'#98ffba'};
export const resonanceFields = {
  gift:resonanceGifts, returnGift:resonanceGifts, motion:resonanceMotions, cue:resonanceCues, color:resonanceColors,
};
// A local rule overrides the campaign default only while its scene is active.
export function validScope(genre,scope,count=genre==='adventure'?4:3) {
  if(scope===undefined) return true;
  if(typeof scope!=='string' || !/^[1-4](?:\.(?:wave|boss))?$/.test(scope)) return false;
  return +scope[0]<=count && (!scope.includes('.') || genre==='shooter');
}

export function withCampaignRule(config,rule) {
  if(!rule.scope) return {...config,resonance:rule};
  return {...config,stageRules:{...config.stageRules,[rule.scope]:rule}};
}

export function validResonance(genre,rule) {
  const events=resonanceEvents[genre];
  const validChain=chain=>Array.isArray(chain) && chain.length>=1 && chain.length<=4 &&
    chain.every(e=>typeof e==='string' && Object.hasOwn(events,e));
  return !!events && validScope(genre,rule?.scope) && validChain(rule?.chain) && (rule.returnChain===undefined || validChain(rule.returnChain)) &&
    ['actorDelay','cameraDelay'].every(k=>rule[k]===undefined || (Number.isInteger(rule[k]) && rule[k]>=-1 && rule[k]<=30)) &&
    ['fxDelay','cueDelay'].every(k=>rule[k]===undefined || (Number.isInteger(rule[k]) && rule[k]>=0 && rule[k]<=30)) &&
    Number.isInteger(rule.span) && rule.span>=1 && rule.span<=8 &&
    Object.entries(resonanceFields).every(([k,choices])=>typeof rule[k]==='string' && Object.hasOwn(choices,rule[k]));
}

export function resonanceSeed(genre) {
  const chain={shooter:['kill','kill'],platformer:['jump','gem'],adventure:['dash','crystal']}[genre];
  return {chain,span:4,gift:'guard',returnGift:'charge',motion:'wave',color:'amber',cue:'onPickup'};
}

const resonanceKey = (id,genre) => 'genplay:resonance:1:'+genre+':'+id;
function emptyEcho() { return {runs:0,beacons:[],history:[]}; }

export function readResonance(id,genre) {
  if(!id) return emptyEcho();
  try {
    const data=JSON.parse(localStorage.getItem(resonanceKey(id,genre)));
    if(!Number.isSafeInteger(data?.runs) || data.runs<0) return emptyEcho();
    const history=data.history.slice(-3).map(r=>({
      won:!!r.won, clears:Math.max(0,Math.min(999,Number(r.clears)||0)),
      chains:r.chains.slice(0,12).filter(c=>Array.isArray(c.chain) && c.chain.length>=1 && c.chain.length<=4 &&
        c.chain.every(e=>typeof e==='string' && Object.hasOwn(resonanceEvents[genre],e)) &&
        Number.isInteger(c.count) && c.count>0 && c.count<=999 && Number.isInteger(c.frames) && c.frames>=0 && c.frames<=480)
        .map(({chain,count,frames})=>({chain,count,frames})),
    }));
    const paths=Array.isArray(data.paths) ? [...new Set(data.paths.filter(n=>[1,2,3,4].includes(n)))] : [];
    return {runs:data.runs,history,...(paths.length && {paths}),beacons:[...new Set(data.beacons.filter(n=>
      (Number.isInteger(n) && n>=1 && n<=4) || (genre==='shooter' && typeof n==='string' && n.includes('.') && validScope(genre,n))))]};
  } catch { return emptyEcho(); }
}

export function forgetResonance(id,genre) {
  try { localStorage.removeItem(resonanceKey(id,genre)); return true; }
  catch { return false; }
}

// Reconstruct playable combos from actual event spacing. Prefer a longer
// sequence after mastery, and a familiar shorter one after a failed run.
export function directResonance(memory) {
  const recent=memory.history.at(-1);
  if(!recent) return [];
  const groups=new Map();
  const target=recent.won || recent.clears>=3 ? 3 : recent.clears ? 2 : 1;
  for(const [i,run] of memory.history.entries()) for(const {chain,count,frames} of run.chains) {
    const key=chain.join('/');
    const entry=groups.get(key) || {chain,count:0,visits:0,frames:0,weight:0};
    entry.count+=count; entry.visits++; entry.frames=Math.max(entry.frames,frames);
    entry.weight+=(i+1)*Math.min(4,count);
    groups.set(key,entry);
  }
  const rank=c=>c.weight+4*c.visits+new Set(c.chain).size*3-7*Math.abs(target-c.chain.length);
  const candidates=[...groups.values()].sort((a,b)=>rank(b)-rank(a));
  const picks=[];
  for(const choice of candidates) {
    if(picks.some(p=>p.rule.chain.at(-1)===choice.chain.at(-1)) && candidates.some(c=>
      !picks.some(p=>p.rule.chain.at(-1)===c.chain.at(-1)))) continue;
    const index=picks.length;
    const sequence=choice.chain;
    const gift=index===0 ? (recent.won?'bonus':recent.clears?'charge':'guard') : index===1?'repair':'bonus';
    picks.push({count:choice.count,visits:choice.visits,rule:{
      chain:sequence,span:Math.min(8,Math.ceil(choice.frames/60)+(recent.won?1:2)),
      gift,returnGift:gift==='charge'?'bonus':'charge',color:['jade','ice','rose'][index],motion:['wave','orbit','star'][index],
      cue:['onButton','onPickup','onJump'][index],
    }});
    if(picks.length===3) break;
  }
  return picks;
}

function newRelay(genre,config,id,previous) {
  const prior=previous?.relay;
  const resume=prior?.id===id && prior?.genre===genre;
  let memory=resume ? prior.memory : readResonance(id,genre);
  // Restarting before the run ends should restore the same door as reloading.
  if(resume && prior.paths?.length) {
    const paths=[...new Set([...(memory.paths || []),...prior.paths])];
    memory={...memory,paths,beacons:[...new Set([...memory.beacons,...paths])]};
  }
  const authored=config?.resonance;
  const fixed=validResonance(genre,authored);
  const defaults=fixed ? authored : directResonance(memory)[0]?.rule;
  const stages=Object.fromEntries(Object.entries(config?.stageRules || {}).filter(
    ([key,rule])=>key===rule?.scope && validResonance(genre,rule)));
  return {genre,id,memory,defaults,stages,defaultFixed:fixed,
    level:0,chain:[],stats:{},clears:0,lit:[],last:-1000,fx:null,progress:0};
}

function activeChain(rule,restored) {
  return restored && rule.returnChain ? rule.returnChain : rule.chain;
}

function openPassage(s,restoring=false) {
  const r=s.relay;
  if(r.genre==='shooter') {
    s.corridor={x:s.player.x+17,until:s.frame+120};
  } else if(r.genre==='platformer') {
    s.airStep=true;
  } else if(s.phaseRooms) {
    // Never open a locked phase gate or alter a creator's room puzzle.
    for(const guard of s.enemies) guard.stun=Math.max(guard.stun,120);
  } else if(!s.passage) {
    // A fixed wall per chamber makes the new route reproducible on return.
    const cell=[29,19,13,29][s.level-1];
    const index=s.blocks.findIndex(b=>b.cell===cell);
    if(index<0) return;
    s.passage=s.blocks.splice(index,1)[0];
    if(restoring || r.assisted || s.player.invincible) return;
    r.paths=[...new Set([...(r.paths || []),s.level])];
    if(!r.id) return;
    // Commit only the route here. A run is counted when it actually ends.
    const world=readResonance(r.id,r.genre);
    world.paths=[...new Set([...(world.paths || []),s.level])];
    world.beacons=[...new Set([...world.beacons,s.level])];
    try { localStorage.setItem(resonanceKey(r.id,r.genre),JSON.stringify(world)); }
    catch { r.saveFailed=true; }
  }
}

function applyGift(s,gift) {
  const r=s.relay;
  if(gift==='passage') openPassage(s);
  else if(gift==='repair') {
    if(s.player.hp<s.maxHp) s.player.hp++;
    else s.score+=15;
  } else if(gift==='guard') s.hurt=Math.max(s.hurt,60);
  else if(gift==='charge') {
    if(r.genre==='adventure') s.cooldown=0;
    if(r.genre==='platformer') s.player.jumps=s.maxJumps;
    if(r.genre==='shooter') s.energy=100;
  } else s.score+=25*activeChain(r.rule,r.restored).length;
}

function rememberCombo(r,chain,frames) {
  const key=chain.join('/');
  const row=r.stats[key] ??= {chain,count:0,frames:0};
  row.count=Math.min(999,row.count+1);
  row.frames=Math.max(row.frames,frames);
}

export function relayEvent(s,event) {
  const r=s.relay;
  if(!r || s.over) return;
  // A boss can enter during the same update as a graze.
  selectScene(s,r);
  r.chain.push({event,frame:s.frame});
  r.chain=r.chain.filter(e=>s.frame-e.frame<=480).slice(-4);
  for(let i=0;i<r.chain.length;i++) {
    rememberCombo(r,r.chain.slice(i).map(e=>e.event),s.frame-r.chain[i].frame);
  }
  if(!r.rule) return;
  // Match suffixes, including repeated prefixes such as jump, jump, gem.
  const {span,gift,cue}=r.rule;
  const chain=activeChain(r.rule,r.restored);
  r.progress=0;
  for(let n=Math.min(chain.length,r.chain.length);n>0;n--) {
    const tail=r.chain.slice(-n);
    if(s.frame-tail[0].frame<=span*60 && tail.every((e,i)=>e.event===chain[i])) {
      r.progress=n;
      r.started=tail[0].frame;
      break;
    }
  }
  if(r.progress!==chain.length) return;
  r.progress=0;
  if(s.frame-r.last<90) return;
  r.last=s.frame;
  r.clears++;
  r.triggerScope=r.rule.scope;
  r.triggerRestored=r.restored;
  if(!r.lit.includes(r.beacon)) r.lit.push(r.beacon);
  r.activeGift=r.restored?r.rule.returnGift:gift;
  applyGift(s,r.activeGift);
  r.fx={frame:s.frame,x:s.player.x+s.player.w/2,y:s.player.y+s.player.h/2};
  r.soundAt=s.frame+(r.rule.cueDelay || 0);
  if(r.soundAt===s.frame) r.sound=cue;
}

function finishRelay(s) {
  const r=s.relay;
  if(!r || r.finished || r.assisted || s.player.invincible || !s.frame || !Object.keys(r.stats).length) return;
  r.finished=true;
  const chains=Object.values(r.stats).sort((a,b)=>b.count-a.count).slice(0,12);
  const m=r.memory;
  const paths=[...new Set([...(m.paths || []),...(r.paths || [])])];
  r.memory={runs:m.runs+1,...(paths.length && {paths}),beacons:[...new Set([...m.beacons,...r.lit])],
    history:[...m.history,{won:!!s.solved,clears:r.clears,chains}].slice(-3)};
  if(r.id) {
    try { localStorage.setItem(resonanceKey(r.id,r.genre),JSON.stringify(r.memory)); }
    catch { r.saveFailed=true; }
  }
}

function selectScene(s,r) {
  const phase=r.genre==='shooter' ? s.phase : null;
  if(r.level===s.level && (phase===r.phase || phase==='refit')) return;
  r.phase=phase;
  const phaseKey=phase && s.level+'.'+phase;
  const local=r.stages[phaseKey] || r.stages[s.level];
  const rule=local || r.defaults;
  if(r.level===s.level && r.rule===rule) return;
  if(r.rule!==rule) {
    r.last=-1000;
    if(r.genre==='shooter') s.corridor=null;
  }
  r.rule=rule;
  r.fixed=!!local || r.defaultFixed;
  r.level=s.level; r.chain=[]; r.progress=0; r.fx=null; r.soundAt=null;
  r.beacon=r.stages[phaseKey] ? phaseKey : s.level;
  if(r.genre==='adventure' && !s.phaseRooms && r.memory.paths?.includes(s.level)) openPassage(s,true);
  r.restored=false;
  if(r.memory.beacons.includes(r.beacon)) {
    r.restored=true;
    applyGift(s,'charge');
    s.hurt=Math.max(150,s.hurt);
  }
}

function syncRelay(s) {
  const r=s.relay;
  if(!r) return;
  selectScene(s,r);
  if(r.soundAt===s.frame) { r.sound=r.rule.cue; r.soundAt=null; }
  if(r.progress && s.frame-r.started>60*r.rule.span) r.progress=0;
  if(s.over) finishRelay(s);
}

// Read only the fixed simulation clock, so seeking a replay and playing a
// standalone export produce the same pose without a second animation timer.
export function cueStrength(s,key) {
  const r=s.relay,delay=r?.rule?.[key];
  if(!r?.fx || !(delay>=0) || s.over || s.reducedMotion || s.phase==='refit') return 0;
  const age=s.frame-r.fx.frame-delay;
  return age>=0 && age<24 ? Math.sin(Math.PI*age/24)**2 : 0;
}

export function pushScene(s,c) {
  const zoom=1+.035*cueStrength(s,'cameraDelay');
  if(zoom===1) return;
  c.translate(320,200);
  c.scale(zoom,zoom);
  c.translate(-320,-200);
}

// The HUD remains in screen space, while taps and drags target the zoomed world.
export function scenePoint(s,x,y) {
  const zoom=1+.035*cueStrength(s,'cameraDelay');
  return [320+(x-320)/zoom,200+(y-200)/zoom];
}

export function drawResonanceCue(c,motion,color,age) {
  c.save();
  c.fillStyle=color;
  c.globalAlpha=1-age/36; c.strokeStyle=color; c.lineWidth=3;
  if(motion==='wave') {
    c.beginPath(); c.arc(0,0,12+age*1.8,0,Math.PI*2); c.stroke();
  } else for(let i=0;i<10;i++) {
    c.rotate(Math.PI/5);
    const d=motion==='star'?10+age*1.9:32;
    c.save();
    if(motion==='orbit') c.rotate(age*.13);
    c.fillRect(d,-2,motion==='star'?11:5,5);
    c.restore();
  }
  c.restore();
}

function drawRelay(s,c,tr,project) {
  const r=s.relay;
  if(!r || s.phase==='refit') return;
  if(s.over) {
    const next=r.stages['1.wave'] || r.stages[1] || (r.defaultFixed?r.defaults:directResonance(r.memory)[0]?.rule);
    const returning=r.memory.beacons.includes(r.stages['1.wave']?'1.wave':1);
    if(!next) return;
    c.save();
    c.fillStyle='#071526ed'; c.fillRect(117,273,406,36);
    c.fillStyle=resonanceColors[next.color]; c.font='bold 14px system-ui'; c.textAlign='center'; c.textBaseline='middle';
    c.fillText(tr('下一局规则')+' · '+activeChain(next,returning).map(e=>tr(resonanceEvents[r.genre][e])).join(' › ')+' → '+
      tr(resonanceGifts[returning?next.returnGift:next.gift]),320,291,395);
    c.restore();
    return;
  }
  c.save();
  const color=resonanceColors[r.rule?.color] || '#ffbc68';
  if(r.restored || r.lit.includes(r.beacon)) {
    c.fillStyle=color;
    c.font='bold 20px system-ui'; c.textAlign='center';
    c.fillText('✦',165,32);
  }
  if(r.rule) {
    const {motion}=r.rule;
    const chain=activeChain(r.rule,r.restored);
    const names=chain.map(e=>tr(resonanceEvents[r.genre][e])).join(' › ');
    const prize=tr(resonanceGifts[r.restored?r.rule.returnGift:r.rule.gift]);
    const age=s.frame-r.last;
    c.fillStyle='#081526dc'; c.fillRect(185,54,270,21);
    c.textAlign='center'; c.textBaseline='middle'; c.font='bold 12px system-ui';
    c.fillStyle=color;
    c.fillText(age<65 ? '✦ '+tr(resonanceGifts[r.activeGift])+' ×'+r.clears : names+' → '+prize+' · '+r.rule.span+'s',320,64,257);
    if(r.progress) c.fillRect(185,74,270*r.progress/chain.length,2);
    const fxAge=age-(r.rule.fxDelay || 0);
    if(r.fx && fxAge>=0 && fxAge<36 && !s.reducedMotion) {
      pushScene(s,c);
      c.translate(...(project?.(s,r.fx.x,r.fx.y,23) || [r.fx.x-(s.camX||0),r.fx.y]));
      drawResonanceCue(c,motion,color,fxAge);
    }
  }
  c.restore();
}

// A missing id means a private rehearsal. It can return to its own world
// through previous, but cannot read or commit a player's world.
export function withResonance(genre,core) {
  return {...core,relayGenre:genre,
    init(field,config={},id,previous) {
      const state=core.init.call(this,field,config);
      state.reducedMotion=!!config.presentation?.reducedMotion;
      if(config.resonance?.mode!=='off') {
        state.relay=newRelay(genre,config,id,previous);
        syncRelay(state);
      }
      return state;
    },
    update(s,input) {
      if(s.over) return;
      if(s.relay && s.relay.level!==s.level) syncRelay(s);
      core.update.call(this,s,input);
      syncRelay(s);
    },
    audio(s,runtime,track) {
      if(s.relay?.sound) {
        s.sound=null; s.note=null;
        if(s.relay.sound!=='silent') runtime.playSfx(s.relay.sound);
        s.relay.sound=null;
      }
      core.audio(s,runtime,track);
    },
    render(s,c,tr=v=>v) {
      core.render(s,c,tr);
      drawRelay(s,c,tr,core.project);
    },
  };
}
