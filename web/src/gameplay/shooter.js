import { relayEvent, withResonance, cueStrength, pushScene, scenePoint } from './resonance.js';
import { DEFAULT_KEYS, clamp, hit } from './engine.js';
import { disc, poly, glow, label, panel, sparks, tickFx, drawFx, meters, arcadeAudio, banner, jewel } from './arcade.js';

const modules = [
  ['僚机','两翼追加斜射','#6debf6'],
  ['超频','主炮射速提升','#ffc95b'],
  ['装甲','修复并增加生命','#91efaa'],
];

function refit(s,choice) {
  const p=s.player;
  if(choice===0) s.wings++;
  if(choice===1) s.fireRate=Math.max(2,Math.floor(s.fireRate*.67));
  if(choice===2) { s.maxHp+=2; p.hp=Math.min(s.maxHp,p.hp+4); }
  p.hp=Math.min(s.maxHp,p.hp+1);
  s.level++;
  s.time=0; s.phase='wave'; s.energy=100;
  s.corridor=null; s.shots=[]; s.bullets=[]; s.beams=[]; s.drops=[];
  p.x=s.W/2-17; p.y=s.H-56;
  s.target=null; s.hurt=60; s.sound='onPickup';
}

function ship(s,type,x,y,vy) {
  const boss=type==='boss', size=boss?94:type==='tank'?44:26;
  const hp=boss?(48+s.level*24)*s.enemyHp:(type==='tank'?5:type==='gun'?2:1)*s.enemyHp;
  return {type,x,y,base:x,w:size,h:boss?62:size,vy,hp,max:hp,age:0};
}

function spread(s,e,n,angle,step,speed) {
  for(let i=0;i<n;i++) {
    const a=angle+(i-(n-1)/2)*step;
    s.shots.push({x:e.x+e.w/2,y:e.y+e.h*.73,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed});
  }
}

function fleet(s,random) {
  const t=s.time,L=s.level;
  if(s.phase==='wave') {
    // Start with a quiet scouting pass before introducing formations.
    if(t<=240 && L===1) {
      if(++s.spawnAcc>s.enemySpawn) {
        s.spawnAcc=0;
        s.enemies.push(ship(s,'scout',20+random()*(s.W-40),-24,s.enemySpeed+random()));
      }
    } else if(t<=s.waveFrames) {
      const gap=Math.max(22,Math.round(s.enemySpawn*(2.65-.32*L)));
      if(t%gap===0) {
        const row=Math.floor(t/gap);
        const base=114+random()*(s.W-228);
        for(let i=-1;i<=1;i++) {
          const type=i===0?(row%3?'gun':'tank'):((row+L)%2?'arc':'scout');
          s.enemies.push(ship(s,type,base+i*76,-40-Math.abs(i)*29,s.enemySpeed*(type==='tank'?.59:1)+.14*L));
        }
      }
    } else if(!s.enemies.length) {
      s.phase='boss';
      s.enemies.push(ship(s,'boss',s.W/2-47,-76,1));
      s.sound='onHit';
    }
  }
  for(const e of s.enemies) {
    const a=++e.age;
    const aim=Math.atan2(s.player.y+17-e.y-e.h*.73,s.player.x+17-e.x-e.w/2);
    if(e.type==='boss') {
      const enraged=e.hp<=e.max*.5;
      e.x=e.base+195*Math.sin(a*.014);
      e.y=Math.min(74,-76+a*1.7)+Math.sin(a*.04)*11;
      if(a<100) continue;
      if(a%(enraged?62:84)===0) spread(s,e,3+L*2,aim,.24,1.55+L*.24);
      if(L>=2 && a%135===0) spread(s,e,14,a*.02,Math.PI/7,1.45);
      if((enraged || L===3) && a%176===0) {
        const x=clamp(s.player.x+17,23,s.W-23);
        s.beams.push({x,life:86});
        if(L===3) s.beams.push({x:x>320?x-132:x+132,life:86});
        s.note='A3';
      }
    } else {
      e.y+=e.vy;
      if(e.type==='arc') e.x=e.base+Math.sin(a*.04)*58;
      if(e.type==='gun' && a===72) spread(s,e,L===3?3:1,aim,.28,2.2);
      if(e.type==='tank' && a%96===0 && e.y<240) spread(s,e,3,aim,.28,1.75);
    }
  }
}

function damage(s) {
  if(s.hurt || s.player.invincible || s.over) return;
  const p=s.player;
  s.hits=(s.hits || 0)+1;
  p.hp--; s.chain=0; s.hurt=96; s.flicker=6; s.sound='onHit';
  sparks(s,p.x+17,p.y+17,'#ff7445',17);
  if(p.hp<=0) s.over=true;
}

function combat(s,pulse) {
  const p=s.player, px=p.x+17, py=p.y+17;
  for(const b of s.bullets) {
    b.y+=s.bulletSpeed; b.x+=b.vx;
    const e=s.enemies.find(e=>e.hp>0 && b.x>e.x && b.x<e.x+e.w && b.y>e.y && b.y<e.y+e.h);
    if(!e) continue;
    b.dead=true;
    e.hp--; e.flash=s.frame+4;
    sparks(s,b.x,b.y,'#90faff',3);
  }
  s.bullets=s.bullets.filter(b=>!b.dead && b.y>-20 && b.x>=0 && b.x<s.W);
  for(const e of s.enemies) {
    const boss=e.type==='boss';
    if(pulse) e.hp-=boss?9:5;
    if(e.hp<=0) {
      relayEvent(s,'kill');
      s.chain=s.frame-s.lastKill<120?s.chain+1:1;
      s.lastKill=s.frame;
      s.score+=s.killScore*(boss?25:Math.min(5,1+Math.floor(s.chain/4)));
      s.energy=Math.min(100,s.energy+12);
      sparks(s,e.x+e.w/2,e.y+e.h/2,'#ffad40',boss?56:14);
      s.note=['E4','G4','A4','C5'][s.chain%4];
      if(boss) {
        s.sound='onWin';
        if(s.level===3) s.won=s.solved=s.over=true;
        else { s.phase='refit'; s.choice=0; s.target=null; }
      } else if(++s.kills%9===0) s.drops.push({x:e.x+e.w/2,y:e.y+e.h/2});
    } else if(hit(p,e) && Math.abs(px-e.x-e.w/2)<e.w/2+6 && Math.abs(py-e.y-e.h/2)<e.h/2+6) damage(s);
  }
  s.enemies=s.enemies.filter(e=>e.hp>0 && e.y<s.H+30);
  if(s.over || s.phase==='refit') return;
  for(const b of s.shots) {
    b.x+=b.vx; b.y+=b.vy;
    if(s.corridor && Math.abs(b.x-s.corridor.x)<42) {
      b.dead=true; s.intercepted=(s.intercepted || 0)+1;
      if(!s.reducedMotion) sparks(s,b.x,b.y,'#84ffe6',3);
      continue;
    }
    const d=Math.hypot(b.x-px,b.y-py);
    if(d<10) { b.dead=true; damage(s); }
    else if(d<26 && !b.grazed && !s.hurt) {
      b.grazed=true; relayEvent(s,'graze');
      s.energy=Math.min(100,s.energy+8);
      sparks(s,b.x,b.y,'#5cffff',4);
    }
  }
  s.shots=s.shots.filter(b=>!b.dead && b.x>-12 && b.x<s.W+12 && b.y>-12 && b.y<s.H+12);
  for(const b of s.beams) {
    if(--b.life<=26 && Math.abs(b.x-px)<21 && !(s.corridor && Math.abs(px-s.corridor.x)<42)) damage(s);
  }
  s.beams=s.beams.filter(b=>b.life>0);
  for(const d of s.drops) {
    d.y+=1.5;
    if(Math.hypot(d.x-px,d.y-py)<27) {
      p.hp=Math.min(s.maxHp,p.hp+1); d.y=s.H+20;
      relayEvent(s,'supply'); s.score+=25; s.sound='onPickup';
    }
  }
  s.drops=s.drops.filter(d=>d.y<s.H+15);
}

export default withResonance('shooter',{
  random:()=>Math.random(),
  resolution:2, drag:true, keys:DEFAULT_KEYS, actionLabel:'脉冲',
  hint:'方向键或拖动飞行 · 自动开火 · 空格释放脉冲 · 左右选择，空格确认',
  init({width:W,height:H,practice},config={}) {
    const cfg=config.player||{}, hp=clamp(Math.round(cfg.hp||1),1,99);
    const s={
      W,H,player:{x:W/2,y:H-50,w:34,h:34,speed:cfg.speed||4.6,hp},maxHp:hp,
      frame:0,time:0,level:1,theme:'flight',score:0,over:false,phase:'wave',hurt:0,
      enemies:[],bullets:[],shots:[],drops:[],fx:[],beams:[],spawnAcc:0,
      energy:0,kills:0,chain:0,lastKill:-200,wings:0,pulse:0,
      fireRate:Math.max(2,Math.round(cfg.fireRate||12)),bulletSpeed:-clamp(Math.abs(cfg.bulletSpeed||7),1,22),
      enemySpawn:Math.max(5,Math.round(config.enemy?.spawnEvery||36)),enemySpeed:config.enemy?.speed||1.6,
      enemyHp:clamp(Math.round(config.enemy?.hp||1),1,10),killScore:config.scoring?.kill??10,
      waveFrames:60*clamp(config.waveSeconds||24,10,60),
    };
    if(practice) {
      for(const choice of practice.kit) refit(s,choice);
      if(practice.boss) {
        s.phase='boss';
        s.time=s.waveFrames;
        s.hurt=0;
        s.enemies.push(ship(s,'boss',W/2-47,-76,1));
      }
      s.sound=null;
    }
    return s;
  },
  onPointer(s,x,y,right,dragging) {
    if(s.over) return;
    if(s.phase==='refit') {
      if(!dragging && !right && x>=53 && x<587 && y>=147 && y<274) refit(s,Math.floor((x-53)/178));
    } else if(right || (!dragging && x>470 && y<57)) s.trigger=true;
    else {
      const [wx,wy]=scenePoint(s,x,y);
      s.target={x:wx,y:wy};
    }
  },
  audio:arcadeAudio,
  spawnEntity(s) {
    s.enemies.push(ship(s,'gun',20+this.random()*(s.W-70),-26,s.enemySpeed));
  },
  update(s,input) {
    if(s.over) return;
    const press=(input.shoot && !s.held)||s.trigger;
    const dx=Number(!!input.right)-Number(!!input.left);
    const dy=Number(!!input.down)-Number(!!input.up);
    s.held=!!input.shoot; s.trigger=false;
    if(s.phase==='refit') {
      if(dx && dx!==s.axis) s.choice=(s.choice+dx+3)%3;
      if(press) refit(s,s.choice);
      s.axis=dx;
      return;
    }
    s.axis=dx;
    if(!s.frame && !dx && !dy && !s.target && !press) return;
    const p=s.player;
    if(dx||dy) s.target=null;
    if(s.target) {
      const x=s.target.x-p.x-17, y=s.target.y-p.y-17;
      const k=p.speed/Math.max(p.speed,Math.hypot(x,y));
      p.x+=x*k; p.y+=y*k;
    } else {
      const speed=p.speed/Math.max(1,Math.hypot(dx,dy));
      p.x+=dx*speed; p.y+=dy*speed;
    }
    p.x=clamp(p.x,0,s.W-p.w);
    p.y=clamp(p.y,42,s.H-p.h);
    tickFx(s);
    const pulse=press && s.energy>=100;
    if(pulse) {
      s.shots=[]; s.beams=[]; s.pulse=24;
      s.energy=0; s.hurt=Math.max(60,s.hurt); s.sound='onJump';
    }
    if(s.pulse) s.pulse--;
    if(s.frame%s.fireRate===0) {
      s.bullets.push({x:p.x+17,y:p.y,vx:0});
      for(let i=1;i<=s.wings;i++) for(const dir of [-1,1]) {
        s.bullets.push({x:p.x+17+14*dir,y:p.y+8,vx:dir*i*.75});
      }
    }
    s.frame++; s.time++;
    if(pulse) relayEvent(s,'pulse');
    if(s.corridor && s.frame>=s.corridor.until) s.corridor=null;
    if(s.frame%5===0) s.energy=Math.min(100,s.energy+1);
    fleet(s,()=>this.random());
    combat(s,pulse);
  },
  render(s,c,tr=v=>v) {
    renderFleet(s,c,tr);
  },
});

const sectors=[
  ['#081631','#213361','#df623e','#ffaf61'],
  ['#051427','#154c63','#08b6be','#8ffff0'],
  ['#190e29','#541d48','#d13554','#ffad92'],
];

function orbit(c,s) {
  const [night,sky,planet,rim]=sectors[s.level-1];
  const bg=c.createLinearGradient(0,0,490,400);
  bg.addColorStop(0,sky); bg.addColorStop(.8,night);
  c.fillStyle=bg; c.fillRect(0,0,640,400);
  const x=462+14*Math.sin(s.frame*.002),y=150;
  glow(c,x,y,265,planet+'98');
  const surface=c.createRadialGradient(x+67,y+80,39,x,y,114);
  surface.addColorStop(0,night); surface.addColorStop(.65,sky); surface.addColorStop(.96,planet); surface.addColorStop(1,rim);
  disc(c,x,y,114,surface);
  c.save(); c.translate(x,y); c.rotate(-.36);
  c.beginPath(); c.arc(0,0,114,0,Math.PI*2); c.clip();
  for(let i=0;i<88;i++) {
    c.fillStyle=i%3===0?'#ffc5880d':'#00001809';
    c.fillRect(-138+i*73%170,i*53%225-113,120,2+i%8);
  }
  c.restore();
  c.save(); c.translate(x,y); c.rotate(-.36);
  for(const [r,w] of [[164,1],[178,10],[190,2],[212,1]]) {
    c.beginPath(); c.ellipse(0,0,r,r*.19,0,-.91,Math.PI+.91);
    c.strokeStyle=rim+'65'; c.lineWidth=w; c.stroke();
  }
  c.restore();
  for(let i=0;i<155;i++) {
    const z=1+i%3, xx=(i*317)%640, yy=(i*i*129+s.frame*.22*z)%408-4;
    c.fillStyle=z===3?'#ffefceac':'#bcdfff70';
    c.fillRect(xx,yy,1,z);
  }
  for(let i=0;i<19;i++) {
    const xx=i*137%640, yy=(i*243+s.frame*.46)%530-65,d=5+i*13%22;
    poly(c,night+'a0',xx-d,yy-4,xx-d*.5,yy-d,xx+d*.43,yy-d,xx+d,yy,xx+.3*d,yy+d,xx-d,yy+d*.35);
    poly(c,rim+'30',xx-d,yy-4,xx-d*.5,yy-d,xx+d*.43,yy-d,xx,yy-d*.63);
  }
}

function fighter(c,x,y,frame,unit='player',flash=false,pose=0) {
  const ally=unit==='player',boss=unit==='boss',gun=unit==='gun';
  const scale=boss?2.7:unit==='tank'?1.12:ally?1:.72;
  c.save(); c.translate(x,y); c.scale(scale,ally?scale:-scale);
  const ink='#091323',edge=flash?'white':ally?'#fff7de':gun?'#ffd270':unit==='arc'?'#c7a4ff':'#ff7788';
  const trim=ally?'#ff7726':gun?'#e27926':unit==='arc'?'#9763ea':'#c72e59';
  glow(c,0,5,30,ally?'#00bfff80':'#fc43645e');
  for(const dir of [-1,1]) {
    c.save(); c.scale(dir,1);
    c.rotate(-.24*pose);
    const jet=20+4*Math.cos(frame*.5)+16*pose;
    poly(c,ally?'#32eaff':'#ff8831',3,9,7,jet,10,10);
    poly(c,'#fff',4,8,7,jet-5,9,9);
    poly(c,ink,1,-14,10,-3,15,-7,20,12,7,10,2,16);
    poly(c,trim,3,-11,9,-1,14,-5,18,10,6,7);
    poly(c,edge,2,-8,16,6,7,4,4,9);
    poly(c,ink,8,1,11,2,14,7,10,5);
    if(boss || unit==='tank') {
      poly(c,ink,12,-9,18,-14,24,-10,22,9,15,14);
      poly(c,edge,16,-9,19,-12,22,-8,20,5,16,2);
      poly(c,trim,14,-7,18,-4,16,8,14,6);
      c.fillStyle='#fff7ac'; c.fillRect(17,-11,3,5);
    }
    c.restore();
  }
  poly(c,ink,-7,6,-3,-13,0,-21,3,-13,7,6,0,14);
  poly(c,edge,-5,6,0,-17,5,6,0,11);
  poly(c,trim,0,-12,5,6,0,11);
  poly(c,ink,-4,4,-2,-5,0,-9,2,-5,4,4,0,7);
  poly(c,ally?'#5df9ff':'#ffcd6e',-2,2,0,-6,2,2,0,4);
  if(boss) { disc(c,0,0,6,ink); jewel(c,0,0,5,'#ff435e'); }
  c.restore();
}

function renderFleet(s,c,tr) {
  const p=s.player, px=p.x+17,py=p.y+17;
  c.save(); pushScene(s,c);
  orbit(c,s);
  for(const b of s.beams) {
    const blast=b.life<=26;
    c.fillStyle=blast?'#ff395dc0':'#ff546842'; c.fillRect(b.x-18,0,36,400);
    c.fillStyle=blast?'#fff9da':'#ff6571'; c.fillRect(b.x-(blast?9:1),0,blast?18:2,400);
    if(!blast) label(c,'!',b.x,278,25);
  }
  if(s.corridor) {
    const {x,until}=s.corridor;
    c.fillStyle='#23fbd128'; c.fillRect(x-42,48,84,352);
    for(const side of [-42,42]) {
      c.fillStyle='#76ffde'; c.fillRect(x+side,48,2,352);
      for(let i=0;i<8;i++) {
        const y=48+i*48-(s.reducedMotion?0:s.frame%48);
        poly(c,'#c7fff4',x+side-4,y+6,x+side,y-5,x+side+4,y+6,x+side,y+2);
      }
    }
    panel(c,x-37,389,74*(until-s.frame)/120,5,'#93ffdb',2);
  }
  for(const b of s.bullets) {
    panel(c,b.x-3,b.y,6,19,'#15daff7d',3);
    panel(c,b.x-1.5,b.y,3,13,'#d3ffff',2);
  }
  for(const e of s.enemies) fighter(c,e.x+e.w/2,e.y+e.h/2,s.frame,e.type,e.flash>s.frame);
  for(const b of s.shots) {
    disc(c,b.x,b.y,7,'#43052c'); disc(c,b.x,b.y,6,'#ff335c'); disc(c,b.x,b.y,3,'#fff8ad');
  }
  for(const d of s.drops) {
    disc(c,d.x,d.y,11,'#0a223d'); label(c,'+',d.x,d.y-1,22,'#78ffb4');
  }
  if(s.pulse) {
    c.strokeStyle='#a5ffff99'; c.lineWidth=s.pulse*.7;
    c.beginPath(); c.arc(px,py,(24-s.pulse)*24,0,Math.PI*2); c.stroke();
  }
  if(s.hurt) disc(c,px,py,24,'#77efff44');
  if(!s.hurt || s.hurt%8<6) fighter(c,px,py,s.frame,'player',false,cueStrength(s,'actorDelay'));
  for(let i=0;i<s.wings;i++) for(const dir of [-1,1]) jewel(c,px+dir*(24+i*12),py+8,6,'#67fdfd');
  drawFx(c,s);
  c.restore();
  const boss=s.enemies.find(e=>e.type==='boss');
  meters(c,s,(boss?tr('母舰'):tr('星域'))+'  0'+s.level+'   /   03     '+String(s.score).padStart(6,'0'),
    tr('脉冲')+'  '+s.energy+'%',s.energy/100,s.energy>=100?'#65fff4':'#ffbc57');
  if(s.phase==='refit') {
    panel(c,0,0,640,400,'#051122d9',0);
    label(c,tr('选择改装'),320,100,26);
    modules.forEach(([name,desc,color],i)=>{
      const x=57+178*i;
      panel(c,x,147,170,127,i===s.choice?color:'#5a697f');
      panel(c,x+2,149,166,123,i===s.choice?'#17344e':'#101e34');
      jewel(c,x+85,175,14,color);
      label(c,tr(name),x+85,214,19,color);
      label(c,tr(desc),x+85,247,13,'#fff','center',155);
    });
    label(c,'◀     ▶      /      ↵',320,314,17);
    return;
  }
  if(boss) {
    panel(c,174,47,292,6,'#071221');
    panel(c,174,47,292*boss.hp/boss.max,6,'#ff506a');
  } else if(!s.over) panel(c,174,46,292*Math.min(1,s.time/s.waveFrames),3,'#81edff');
  if(s.chain>=2 && s.frame-s.lastKill<120) label(c,s.chain+' HIT',23,63,16,'#ffda84','left');
  if(!s.frame) {
    for(let i=0;i<3;i++) fighter(c,120+i*72,128-Math.abs(1-i)*33,0,['arc','tank','gun'][i]);
    panel(c,128,158,384,90,'#071125b5',12);
    label(c,'S T A R   /   0 1',320,185,14,'#ffcb8f');
    label(c,tr('击破三艘母舰'),320,220,32,'#fff','center',362);
    panel(c,154,257,332,37);
    label(c,tr('移动开始 · 擦弹充能，脉冲清屏'),320,275,15,'#fff2cf','center',311);
  }
  if(s.over) banner(c,s,tr);
}
