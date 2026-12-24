import { relayEvent, withResonance } from './resonance.js';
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
const at=(cell)=>({x:64+cell%9*64,y:90+Math.floor(cell/9)*62});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

function enterRoom(s) {
  const [name,map]=chambers[s.level-1];
  s.name=name; s.clock=0; s.coins=[]; s.enemies=[]; s.blocks=[]; s.fx=[]; s.rays=[];
  s.target=null; s.dash=0; s.cooldown=0; s.hurt=0;
  for(const [i,symbol] of [...map.join('')].entries()) {
    const {x,y}=at(i);
    if(symbol==='@') Object.assign(s.player,{x:x-12,y:y-12,dx:1,dy:0});
    if(symbol==='>') s.exit={x,y};
    if(symbol==='#') s.blocks.push({x:x-25,y:y-24,w:50,h:48});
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
      const radius=dir==='x'?116:100;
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
  if(s.level>1 && s.clock%gap===0) {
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
  resolution:2, drag:true, keys:DEFAULT_KEYS, actionLabel:'冲刺',
  hint:'方向键或拖动移动 · 空格冲刺穿过守卫 · 集齐水晶进入传送门',
  init({width:W,height:H},config={}) {
    const hp=clamp(Math.round(config.player?.hp||4),1,99);
    const s={W,H,level:1,theme:'temple',over:false,score:0,frame:0,maxHp:hp,
      player:{w:24,h:24,speed:clamp(config.player?.speed||4.6,1,10),hp},
      spawnEvery:clamp(Math.round(config.enemy?.spawnEvery||36),18,180),
      enemySpeed:clamp(config.enemy?.speed||1.6,.3,6),
      coinSpeed:clamp(config.coin?.speed||1.2,.1,6),coinValue:config.scoring?.coin??5,
    };
    enterRoom(s);
    return s;
  },
  audio:arcadeAudio,
  spawnEntity(s) {
    s.enemies.push({...s.exit,type:'!',age:0,stun:0,dx:0,dy:0});
  },
  onPointer(s,x,y,right,dragging) {
    if(right || (!dragging && x>470 && y<56)) s.trigger=true;
    else s.target={x,y};
  },
  update(s,input) {
    if(s.over) return;
    const p=s.player;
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
      if(s.blocks.some(b=>hit(p,b))) p[axis]=last;
    }
    if(s.target && d<=speed) s.target=null;
    const hero={x:p.x+12,y:p.y+12};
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
      if(s.level===chambers.length) s.solved=s.won=s.over=true;
      else { s.level++; p.hp=Math.min(p.hp+1,s.maxHp); enterRoom(s); s.sound='onWin'; }
    }
  },
  render(s,c,tr=v=>v) {
    const color=colors[s.level-1];
    temple(c,s,color);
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
    if(s.hurt%8<5) {
      disc(c,0,6,15,'#000b1766');
      glow(c,0,0,35,s.dash?'#b4fff8':'#55ebff88');
      poly(c,'#0d2634',-16,-3,-12,-16,0,-22,12,-14,16,-4,11,4,15,16,0,12,-15,16,-10,4);
      poly(c,'#54f0d1',-14,-5,-10,-14,0,-19,10,-12,14,-4,9,2,12,13,-12,13,-8,2);
      panel(c,-10,-11,23,15,'#102238');
      disc(c,-2,-4,2,'#fdfab8'); disc(c,8,-4,2,'#fdfab8');
      poly(c,'#ff8c2f',-10,2,11,3,8,7,-23,8);
    }
    c.restore();
    drawFx(c,s);
    meters(c,s,'0'+s.level+'   /   '+tr(s.name)+'     ◆ '+(s.total-s.coins.length)+' / '+s.total,
      tr('冲刺')+'   '+(s.cooldown?Math.ceil(s.cooldown/6)/10+' s':'✓'),1-s.cooldown/62,color);
    banner(c,s,tr,!s.frame?tr('集齐水晶打开传送门 · 冲刺可击晕守卫'):null);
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
