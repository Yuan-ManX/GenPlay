import { islandCamera, islandView, drawIsland } from './diorama.js';
import { isPhaseSet, phasePoint, solveRoom } from './phaseGrid.js';
import { relayEvent, withResonance, cueStrength, pushScene, scenePoint } from './resonance.js';
import { DEFAULT_KEYS, clamp, hit } from './engine.js';
import { disc, poly, glow, label, panel, jewel, sparks, tickFx, drawFx, meters, banner, arcadeAudio } from './arcade.js';

// Each room is a 9 x 5 grid. Crystals drift on short orbits, sentries
// patrol a lane, and a hunter charges the player's last visible position.
const chambers=[
  ['林间门廊',[
    '..*.....>',
    '.##..##..',
    '...-...*.',
    '.##..##..',
    '@...*....',
  ]],
  ['水晶回廊',[
    '*...#...>',
    '..|.#.*..',
    '##..-..##',
    '....#.|..',
    '@.*.#...*',
  ]],
  ['守卫大厅',[
    '..*...*..',
    '.#..#..#.',
    '@.-.!.-.>',
    '.#..#..#.',
    '..*...*..',
  ]],
  ['日蚀神殿',[
    '*...|...*',
    '.##...##.',
    '@..!*..->',
    '.##...##.',
    '*...|...*',
  ]],
];
const colors=['#74ffd2','#7ddcff','#ffb464','#fa98cd'];
const at=phasePoint;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

function enterRoom(s) {
  const [name,map]=s.phaseRooms ? ['双相遗迹',s.phaseRooms[s.level-1]] : chambers[s.level-1];
  if (s.phaseRooms) {
    s.guideKey=null; s.phase='A'; s.switches=[]; s.gates=[]; s.pad=null; s.wave=0;
  }
  s.passage=null; s.name=name; s.clock=0; s.coins=[]; s.enemies=[]; s.blocks=[]; s.fx=[]; s.rays=[];
  s.target=null; s.dash=0; s.cooldown=0; s.hurt=0;
  for(const [i,symbol] of [...map.join('')].entries()) {
    const {x,y}=at(i);
    if(symbol==='o') s.switches.push({x,y,i});
    if(symbol==='A' || symbol==='B') s.gates.push({x:x-25,y:y-24,w:50,h:48,phase:symbol});
    if(symbol==='@') Object.assign(s.player,{x:x-12,y:y-12,dx:1,dy:0});
    if(symbol==='>') s.exit={x,y};
    if(symbol==='#') s.blocks.push({cell:i,x:x-25,y:y-24,w:50,h:48});
    if(symbol==='*') s.coins.push({x,y,cx:x,cy:y,phase:i});
    if('-|!'.includes(symbol)) s.enemies.push({x,y,cx:x,cy:y,type:symbol,stun:0,age:0,dx:0,dy:0});
  }
  s.total=s.coins.length;
}

function defend(s) {
  const p=s.player;
  if(p.invincible || s.hurt || s.dash) return;
  s.hurt=76; s.flicker=6; s.sound='onHit';
  sparks(s,p.x+12,p.y+12,'#ff7644',14);
  if(--p.hp<=0) s.over=true;
}

function guards(s,hero) {
  for(const e of s.enemies) {
    if(e.stun) { e.stun--; continue; }
    e.age++;
    if(e.type==='!') {
      const t=e.age%150;
      if(t===76) {
        const length=Math.max(1,distance(e,hero));
        e.dx=(hero.x-e.x)/length; e.dy=(hero.y-e.y)/length;
        s.note='D3';
      }
      if(t>=110 && t<143) {
        const speed=3.4+s.enemySpeed;
        e.x=clamp(e.x+e.dx*speed,43,597);
        e.y=clamp(e.y+e.dy*speed,69,355);
      }
    } else {
      const dir=e.type==='-'?'x':'y';
      const radius=s.phaseRooms
        ? dir==='x'?Math.min(116,e.cx-42,598-e.cx):Math.min(100,e.cy-64,361-e.cy)
        : dir==='x'?116:100;
      e[dir]=e['c'+dir]+Math.sin(e.age*s.enemySpeed/radius)*radius;
    }
    if(distance(hero,e)<26) {
      if(s.dash) {
        e.stun=142; relayEvent(s,'stun'); s.sound='onHit';
        sparks(s,e.x,e.y,'#87ffc5',14);
      } else defend(s);
    }
  }
  // Beams mark the targeted lane for one second before they become solid.
  const gap=s.spawnEvery*3+55;
  if(!s.phaseRooms && s.level>1 && s.clock%gap===0) {
    const dir=Math.floor(s.clock/gap)%2?'x':'y';
    s.rays.push({dir,at:hero[dir],life:85});
    s.note='C3';
  }
  for(const ray of s.rays) {
    if(--ray.life<=25 && Math.abs(hero[ray.dir]-ray.at)<18) defend(s);
  }
  s.rays=s.rays.filter(r=>r.life>0);
}

export default withResonance('adventure',{
  resolution:2, drag:true, keys:{...DEFAULT_KEYS,h:'hint',H:'hint'}, actionLabel:'冲刺',
  hint:'方向键或拖动移动 · 空格冲刺穿过守卫 · 集齐水晶进入传送门',
  init({width:W,height:H,practice},config={}) {
    const hp=clamp(Math.round(config.player?.hp||4),1,99);
    const s={W,H,level:1,theme:'temple',over:false,score:0,frame:0,maxHp:hp,
      player:{w:24,h:24,speed:clamp(config.player?.speed||4.6,1,10),hp},
      spawnEvery:clamp(Math.round(config.enemy?.spawnEvery||36),18,180),
      enemySpeed:clamp(config.enemy?.speed||1.6,.3,6),
      coinSpeed:clamp(config.coin?.speed||1.2,.1,6),coinValue:config.scoring?.coin??5,
    };
    if(isPhaseSet(config.phaseRooms)) {
      s.phaseRooms=config.phaseRooms;
      const view=islandView(config.diorama);
      if (view) s.diorama=view;
      s.flips=0;
    }
    if(practice) s.level=practice.stage;
    enterRoom(s);
    return s;
  },
  audio:arcadeAudio,
  spawnEntity(s) {
    s.enemies.push({...s.exit,type:'!',age:0,stun:0,dx:0,dy:0});
  },
  project(s,x,y,z) {
    return s.diorama && islandCamera(s.shot || s.diorama).point(x,y,z);
  },
  onScreenPointer(s,x,y,right,dragging) {
    if (right || (!dragging && y<56 && x>=420)) return this.onPointer(s,x,y,right,dragging);
    [x,y]=scenePoint(s,x,y);
    if(!s.diorama) return this.onPointer(s,x,y,right,dragging);
    const camera=islandCamera(s.diorama);
    const [wx,wy]=camera.floor(x,y);
    // Taps can land on a raised gem or door as well as the tile below it.
    // Direct floor drags and precise cell-center taps retain their targets.
    const dx=wx-64-Math.round((wx-64)/64)*64,dy=wy-90-Math.round((wy-90)/62)*62;
    if (!dragging && Math.hypot(dx,dy)>8) {
      for (const item of s.coins.length ? s.coins : [s.exit]) {
        const door=item===s.exit;
        const [u,v]=camera.point(item.x,item.y,door ? 28 : 23);
        if (Math.hypot(x-u,y-v)<camera.scale*(door ? 21 : 13)) {
          s.target={x:item.cx ?? item.x,y:item.cy ?? item.y};
          return;
        }
      }
    }
    s.target={x:clamp(wx,42,598),y:clamp(wy,69,368)};
  },
  onPointer(s,x,y,right,dragging) {
    if(s.phaseRooms && !right && !dragging && x>=420 && x<=470 && y<52) {
      s.showPath=!s.showPath; s.target=null; return;
    }
    if(right || (!dragging && x>470 && y<56)) s.trigger=true;
    else s.target={x,y};
  },
  update(s,input) {
    if(s.over) return;
    const p=s.player;
    if(s.phaseRooms) {
      if(input.hint && !s.hintHeld) s.showPath=!s.showPath;
      s.hintHeld=!!input.hint;
      if(s.showPath) updateGuide(s);
    }
    let dx=Number(!!input.right)-Number(!!input.left),dy=Number(!!input.down)-Number(!!input.up);
    if(!s.frame && !s.target && !dx && !dy && !input.shoot && !s.trigger) return;
    s.frame++; s.clock++;
    tickFx(s);
    if(s.cooldown) s.cooldown--;
    if(s.dash) s.dash--;
    if(dx || dy) s.target=null;
    if(s.target) { dx=s.target.x-p.x-12; dy=s.target.y-p.y-12; }
    const d=Math.hypot(dx,dy);
    if(!s.dash && d>0) { p.dx=dx/d; p.dy=dy/d; }
    if(((input.shoot && !s.held)||s.trigger) && !s.cooldown) {
      s.dash=11; s.cooldown=62; relayEvent(s,'dash'); s.sound='onJump';
    }
    s.held=!!input.shoot; s.trigger=false;
    const speed=s.dash?10:d===0?0:s.target?Math.min(d,p.speed):p.speed;
    if(s.dash) sparks(s,p.x+12,p.y+12,colors[s.level-1],2);
    for(const axis of ['x','y']) {
      const last=p[axis];
      p[axis]+=p['d'+axis]*speed;
      p[axis]=axis==='x'?clamp(p.x,30,586):clamp(p.y,57,356);
      if(s.blocks.some(b=>hit(p,b)) || s.gates?.some(g=>g.phase!==s.phase && hit(p,g))) p[axis]=last;
    }
    if(s.target && d<=speed) s.target=null;
    const hero={x:p.x+12,y:p.y+12};
    if(s.phaseRooms) {
      if(s.wave) s.wave--;
      if(s.pad && (Math.abs(s.pad.x-hero.x)>=32 || Math.abs(s.pad.y-hero.y)>=31)) s.pad=null;
      const pad=s.switches.find(t=>Math.abs(t.x-hero.x)<=24 && Math.abs(t.y-hero.y)<=24);
      if(pad && !s.pad) {
        s.pad=pad; s.flips++; s.phase=s.phase==='A'?'B':'A';
        s.wave=s.reducedMotion?0:26; s.origin=pad; s.sound='onPickup';
        if(!s.reducedMotion) sparks(s,pad.x,pad.y,phaseTint[s.phase],16);
      }
    }
    // An optional detour. The arch stays open across visits, but its
    // defensive burst can be earned only once per visit to this room.
    const gate=s.passage;
    if(gate && !gate.crossed && Math.hypot(hero.x-gate.x-25,hero.y-gate.y-24)<=19) {
      gate.crossed=s.frame;
      s.rays=[];
      for(const guard of s.enemies) guard.stun=Math.max(guard.stun,121);
      s.score+=25; s.sound='onPickup';
      if(!s.reducedMotion) sparks(s,hero.x,hero.y,'#70ffcd',24);
    }
    guards(s,hero);
    if(s.over) return;
    for(const coin of s.coins) {
      const angle=s.clock*s.coinSpeed*.032+coin.phase;
      coin.x=coin.cx+Math.cos(angle)*16; coin.y=coin.cy+Math.sin(angle)*18;
      if(distance(hero,coin)<24) {
        s.score+=s.coinValue; coin.dead=true; relayEvent(s,'crystal'); s.sound='onPickup';
        sparks(s,coin.x,coin.y,'#ffd24a',15);
      }
    }
    s.coins=s.coins.filter(coin=>!coin.dead);
    if(!s.coins.length && distance(hero,s.exit)<29) {
      s.score+=25+s.level*5;
      if(s.level===(s.phaseRooms || chambers).length) s.solved=s.won=s.over=true;
      else { s.level++; p.hp=Math.min(p.hp+1,s.maxHp); enterRoom(s); s.sound='onWin'; }
    }
  },
  render(s,c,tr=v=>v) {
    if(s.diorama) return drawIsland(s,c,tr);
    const color=s.phaseRooms ? phaseTint[s.phase] : colors[s.level-1];
    c.save(); pushScene(s,c);
    temple(c,s,color);
    if(s.phaseRooms) {
      drawPhase(c,s,color);
      if(s.showPath && s.guideKey && s.trail) drawGuide(c,s);
    }
    const {x,y}=s.exit,open=!s.coins.length;
    glow(c,x,y,52,color+(open?'cc':'37'));
    for(let i=0;i<3;i++) {
      c.beginPath(); c.ellipse(x,y,22-i*5,30-i*4,0,0,2*Math.PI);
      c.fillStyle=i===0?'#0a1325':open?color+'b4':'#23384a'; c.fill();
      c.lineWidth=2; c.strokeStyle=open?'#fff9db':'#728197'; c.stroke();
    }
    if(open) label(c,'➜',x,y,23,'#14364a');
    else {
      panel(c,x-5,y-10,10,12,'#7d8896',5);
      panel(c,x-3,y-8,6,7,'#162a38',3);
      panel(c,x-8,y-3,16,11,'#dae3d1',2);
    }
    for(const r of s.rays) {
      c.save();
      if(r.dir==='x') c.translate(r.at,56);
      else { c.translate(610,r.at); c.rotate(Math.PI/2); }
      const length=r.dir==='x'?320:580;
      c.fillStyle=r.life>25?'#ff53503d':'#ff4926cd'; c.fillRect(-12,0,24,length);
      c.fillStyle=r.life>25?'#ff7554':'#fff8c5'; c.fillRect(-2,0,4,length);
      c.restore();
    }
    for(const coin of s.coins) jewel(c,coin.x,coin.y,14,'#ffd62e');
    for(const e of s.enemies) {
      c.save(); c.translate(e.x,e.y);
      if(e.stun) { c.globalAlpha=.42; label(c,'✦',0,-23,18,'#fcfb7e'); }
      else if(e.type==='!' && e.age%150>=76 && e.age%150<110) {
        c.beginPath(); c.moveTo(0,0); c.lineTo(e.dx*175,e.dy*175);
        c.strokeStyle='#ff645f98'; c.lineWidth=12; c.stroke();
      }
      glow(c,0,0,33,'#ff39498a');
      poly(c,'#411d38',-18,-15,0,-9,18,-15,16,7,0,19,-16,7);
      poly(c,e.type==='!'?'#ff8a35':'#d65260',-16,-19,0,-10,16,-19,11,5,0,14,-11,5);
      poly(c,'#291e32',-12,-6,0,-2,12,-6,6,6,-6,6);
      disc(c,0,0,4,'#fff5ba');
      c.restore();
    }
    const p=s.player;
    c.save(); c.translate(p.x+12,p.y+12);
    if(p.dx<0) c.scale(-1,1);
    const pose=cueStrength(s,'actorDelay');
    if(s.hurt%8<5) {
      disc(c,0,6,15,'#000b1766');
      c.translate(0,-6*pose); c.rotate(.16*pose);
      glow(c,0,0,35,s.dash?'#b4fff8':'#55ebff88');
      poly(c,'#0d2634',-16,-3,-12,-16,0,-22,12,-14,16,-4,11,4,15,16,0,12,-15,16,-10,4);
      poly(c,'#54f0d1',-14,-5,-10,-14,0,-19,10,-12,14,-4,9,2,12,13,-12,13,-8,2);
      panel(c,-10,-11,23,15,'#102238');
      disc(c,-2,-4,2,'#fdfab8'); disc(c,8,-4,2,'#fdfab8');
      poly(c,'#ff8c2f',-10,2,11,3,8,7,-23-7*pose,8-14*pose);
    }
    c.restore();
    drawFx(c,s);
    c.restore();
    const heading=s.phaseRooms ? s.level+'/'+s.phaseRooms.length+'   '+(s.phase==='A'?'▲ ':'◆ ')+tr(s.phase==='A'?'琥珀':'潮汐') : '0'+s.level+'   /   '+tr(s.name);
    meters(c,s,heading+'     ◆ '+(s.total-s.coins.length)+' / '+s.total,
      tr('冲刺')+'   '+(s.cooldown?Math.ceil(s.cooldown/6)/10+' s':'✓'),1-s.cooldown/62,color);
    if(s.phaseRooms) {
      disc(c,447,27,13,s.showPath?color:'#274053');
      label(c,'?',447,27,16,s.showPath?'#101a26':'#e5f8ff');
    }
    if(s.passage && s.frame && !s.over) {
      const {crossed}=s.passage;
      if(!crossed || s.frame-crossed<105) {
        label(c,tr(crossed?'守卫已停驻 · +25':'穿过绿门，暂停守卫'),320,389,13,'#acffda','center',400);
      }
    }
    banner(c,s,tr,!s.frame?tr(s.phaseRooms?'踩换相台切换门 · 集齐水晶进入出口':'集齐水晶打开传送门 · 冲刺可击晕守卫'):null);
  },
});

function temple(c,s,accent) {
  c.fillStyle='#0c1826'; c.fillRect(0,0,640,400);
  panel(c,19,46,602,342,accent+'44',14);
  panel(c,24,51,592,332,'#0c222c',12);
  for(let i=0;i<45;i++) {
    const {x,y}=at(i);
    const tile=['#204348','#244950','#21474e','#224148'][(i*i*3+i*7+s.level)%4];
    panel(c,x-31,y-30,62,60,tile,5);
    panel(c,x-29,y-28,58,54,accent+'08',5);
    if(i%4===0) poly(c,'#0f343a91',x-28,y-21,x-4,y-11,x-17,y-3,x-14,y+4,x-5,y-1,x-10,y-4,x+1,y-12);
  }
  if(s.passage) {
    const {x,y}=s.passage;
    glow(c,x+25,y+24,44,'#54fad05c');
    for(const side of [x,x+44]) {
      panel(c,side,y,6,48,'#102932',3);
      panel(c,side+1,y+4,4,40,'#70ffcd',2);
    }
    if(s.passage.crossed) label(c,'✓',x+25,y+24,21,'#9af6d8');
    else for(let i=0;i<3;i++) {
      const cy=y+12+i*12+(s.reducedMotion?0:Math.cos(s.clock*.07)*3);
      poly(c,'#abffdf',x+15,cy+2,x+25,cy-4,x+35,cy+2,x+25,cy);
    }
  }
  for(const b of s.blocks) {
    const {x,y}=b;
    panel(c,x-2,y+5,55,52,'#0d2835');
    panel(c,x,y-2,51,49,'#477375');
    panel(c,x-2,y-7,55,45,'#7ea396');
    panel(c,x+2,y-4,47,38,'#3b6564');
    panel(c,x+6,y,39,31,'#588380');
    poly(c,accent+'92',x+25,y+3,x+36,y+15,x+25,y+28,x+14,y+15);
    poly(c,'#406e69',x+25,y+8,x+31,y+15,x+25,y+22,x+19,y+15);
  }
  for(const x of [16,624]) for(let i=0;i<7;i++) {
    const y=i*49+63;
    if(i%2===0) {
      panel(c,x-9,y-5,18,31,'#733f30',4);
      glow(c,x,y,47,'#ff904cab');
      disc(c,x,y,9,'#ff7136'); disc(c,x,y+2,6,'#fff9af');
    } else {
      for(let j=0;j<10;j++) disc(c,x+Math.cos(j*2)*10,y+j*3-13,10-j*.4,j%2?'#226059':'#347a5d');
    }
  }
  for(let i=0;i<35;i++) disc(c,32+i*131%570,58+(i*157+s.frame*.22)%309,i%2+1,accent+'75');
}

const phaseTint={A:'#ffa44c',B:'#53e8fc'};

function drawPhase(c,s,color) {
  c.save();
  for(const pad of s.switches) {
    c.save(); c.translate(pad.x,pad.y);
    const pulse=s.reducedMotion?0:Math.sin(s.clock*.06);
    glow(c,0,0,39,color+'90');
    disc(c,0,4,24,'#0c1825');
    disc(c,0,0,22,'#152e40');
    for(const phase of ['A','B']) {
      c.rotate(Math.PI);
      const tint=phaseTint[phase];
      c.beginPath(); c.arc(0,0,19+pulse,.18,2.82);
      c.strokeStyle=tint; c.lineWidth=3; c.stroke();
      poly(c,tint,20,0,13,7,24,8);
    }
    poly(c,phaseTint.A,0,-12,10,-2,-10,-2);
    poly(c,phaseTint.B,0,12,10,2,-10,2);
    c.restore();
  }
  for(const g of s.gates) {
    const tint=phaseTint[g.phase], open=s.phase===g.phase;
    c.save(); c.translate(g.x+25,g.y+24);
    glow(c,0,0,42,tint+(open?'50':'a0'));
    panel(c,-26,-25,52,50,open?tint+'21':'#101622',7);
    if(!open) {
      panel(c,-22,-21,44,42,tint+'48',4);
      for(let i=-16;i<=16;i+=8) panel(c,i-1,-19,3,38,tint+'b0',1);
      disc(c,0,0,14,'#0d1722');
    }
    for(const side of [-1,1]) {
      const x=side*23;
      panel(c,x-3,-23,6,46,tint,2);
      panel(c,x-1,-22,2,42,'#fffee9',1);
      for(const y of [-22,22]) panel(c,side*19-7,y-2,14,4,tint,2);
    }
    if(open) c.globalAlpha=.52;
    if(g.phase==='A') poly(c,tint,0,-10,10,7,-10,7);
    else poly(c,tint,0,-10,9,0,0,10,-9,0);
    c.restore();
  }
  if(s.wave) {
    c.globalAlpha=s.wave/26;
    c.beginPath(); c.arc(s.origin.x,s.origin.y,18+(26-s.wave)*6,0,Math.PI*2);
    c.strokeStyle=color; c.lineWidth=3; c.stroke();
  }
  c.restore();
}

// Replan only on a tile, switch or pickup change. The guide is a hint about
// topology, so a nearby patrol can still force the player to move or dash.
function updateGuide(s) {
  const col=clamp(Math.round((s.player.x+12-64)/64),0,8);
  const row=clamp(Math.round((s.player.y+12-90)/62),0,4);
  const cell=col+9*row;
  const key=[cell,s.phase,s.coins.length,s.pad?.i].join('/');
  if(s.guideKey===key) return;
  const rows=s.phaseRooms[s.level-1];
  const entering=rows[row][col]==='o' && !s.pad;
  const phase=entering ? s.phase==='A'?'B':'A' : s.phase;
  const solution=solveRoom(rows,{cell,phase,crystals:s.coins.map(coin=>coin.phase)});
  s.guideKey=key;
  // Stop at the next objective rather than drawing opposite arrows over
  // each other when the player must backtrack through the same corridor.
  const stop=solution.path?.findIndex(({cell},i)=>i>0 &&
    (rows[Math.floor(cell/9)][cell%9]==='o' || s.coins.some(coin=>coin.phase===cell)));
  s.trail=solution.path?.slice(0,stop>0 ? Math.min(stop+1,7) : 7);
}

function drawGuide(c,s) {
  for(let i=1;i<s.trail.length;i++) {
    const a=at(s.trail[i-1].cell),b=at(s.trail[i].cell);
    c.save();
    c.translate((a.x+b.x)/2,(a.y+b.y)/2);
    c.rotate(Math.atan2(b.y-a.y,b.x-a.x));
    c.globalAlpha=1-i*.085;
    const color=phaseTint[s.trail[i-1].phase];
    disc(c,0,0,10,'#0a1525cc');
    poly(c,color,-5,-6,0,-6,6,0,0,6,-5,6,1,0);
    c.restore();
  }
}
