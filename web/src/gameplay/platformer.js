import { relayEvent, withResonance, cueStrength, pushScene } from './resonance.js';
import { clamp, hit } from './engine.js';
import { disc, poly, panel, label, jewel, highlands, sparks, tickFx, drawFx, meters, banner, arcadeAudio } from './arcade.js';

const routes=[
  ['浮云谷',[0,-55,-32,58,-50,42,24],['grass','grass','grass','patrol','spring','grass','flag']],
  ['落霞峰',[0,-72,40,-60,45,-38,49],['grass','lift','patrol','crumble','grass','lift','flag']],
  ['月光崖',[0,-46,-45,66,-68,49,44],['grass','crumble','lift','patrol','crumble','lift','flag']],
];

function buildCourse(s) {
  const {platform:cfg={},enemy={}}=s.config;
  const [name,rises,kinds]=routes[s.level-1];
  s.name=name;
  s.platforms=[]; s.coins=[]; s.enemies=[]; s.fx=[];
  s.camX=0; s.checkpoint=0; s.clock=0; s.trail=[];
  let x=0,y=312;
  const count=clamp(Math.round(cfg.count||5),3,12);
  for(let i=0;i<count+2;i++) {
    const step=i===0?0:i===count+1?6:(i-1)%5+1;
    const kind=kinds[step];
    const w=!i?260:kind==='flag'?258:kind==='patrol'?198:kind==='crumble'?107:145;
    y=clamp(y+rises[step]*clamp((cfg.heightVar||60)/60,.45,1.2),172,324);
    const checkpoint=i===Math.ceil(count/2);
    const tile={x,y,base:y,w,kind:checkpoint && kind!=='spring'?'grass':kind,checkpoint};
    s.platforms.push(tile);
    const bonus=step!==0 && step!==6 && step%2===0;
    if(step!==6) {
      s.coins.push({x:x+w*.5,y:y-37,r:9});
      if(bonus) s.coins.push({x:x+w*.5+28,y:y-104,r:11,bonus:true});
    }
    if((kind==='patrol' && !checkpoint) || (i>0 && !checkpoint && kind==='grass' && (enemy.spawnEvery||90)<70)) {
      s.enemies.push({x:x+w*.67,y:y-25,w:29,h:25,base:x+w*.67,
        range:Math.min(w*.23,enemy.patrolRange||80),speed:enemy.speed||1.4});
    }
    // Apply a local ledge after rewards and patrols have been placed. Keep
    // the original right edge, spring centre and all following gaps fixed.
    const ledge=i>0 && i<=count && cfg.landings?.[s.level===1 ? i : s.level+'.'+i];
    if(tile.kind==='lift') tile.phase=clamp(ledge?.lift || 0,-60,60);
    if(tile.kind==='crumble') tile.hold=clamp(ledge?.crumble || 32,32,96);
    if(tile.kind==='spring') tile.power=clamp(ledge?.spring || 118,90,150);
    if(ledge && Number.isInteger(ledge.extend) && ledge.extend>0) {
      const prev=s.platforms[i-1];
      const limit=Math.min(96,Math.floor(x-prev.x-prev.w-40));
      tile.extend=clamp(ledge.extend,0,limit);
      tile.x-=tile.extend;
      tile.w+=tile.extend;
      if(ledge.checkpoint===true && tile.kind==='grass' && !s.enemies.some(e=>e.base>=x)) tile.checkpoint=true;
    }
    const low=cfg.gapMin||80,high=cfg.gapMax||160;
    const gap=low+(high-low)*((i*3+s.level)%5)/5;
    x+=w+clamp(gap+(s.level-2)*10,48,165);
  }
  s.finish=s.platforms.at(-1).x+150;
  s.total=s.coins.length;
  respawn(s);
}

function respawn(s) {
  s.trail=[]; s.airStep=false;
  const tile=s.platforms[s.checkpoint];
  Object.assign(s.player,{x:tile.x+(tile.extend||0)+(s.checkpoint?15:59),y:tile.y-32,vy:0,vx:0,
    ground:s.checkpoint,jumps:s.maxJumps,coyote:6,buffer:0});
  s.camX=clamp(s.player.x-190,0,s.finish-532);
  for(const t of s.platforms) t.crack=0;
}

function fall(s) {
  const p=s.player;
  s.falls=(s.falls||0)+1;
  if(!p.invincible) p.hp--;
  if(p.hp<=0) { s.over=true; return; }
  respawn(s);
  s.hurt=84; s.flicker=6; s.sound='onHit';
}

function hop(s,force) {
  const p=s.player;
  p.ground=-1; p.vy=-force; p.coyote=0; p.buffer=0;
  p.jumps=Math.max(0,p.jumps-1);
  s.sound='onJump';
  sparks(s,p.x+14,p.y+30,'#fff5c7',6);
}

export default withResonance('platformer',{
  random:()=>Math.random(), resolution:2,
  keys:{a:'left',d:'right',ArrowLeft:'left',ArrowRight:'right',w:'jump',ArrowUp:'jump',' ':'jump',Enter:'jump'},
  hint:'左右移动 · 空格二段跳 · 踩怪、过旗存档，抵达鸟居',
  init({width:W,height:H,practice},config={}) {
    const cfg=config.player||{}, hp=clamp(Math.round(cfg.hp||4),1,99);
    const s={
      W,H,config,level:practice?.stage ?? 1,theme:'cloud',frame:0,score:0,over:false,hurt:0,maxHp:hp,
      player:{w:28,h:32,hp,face:1,speed:clamp(cfg.speed||3.2,1,12)},
      maxJumps:clamp(Math.round(cfg.maxJumps||2),1,6),jumpForce:clamp(cfg.jumpForce||11,2,24),
      gravity:clamp(cfg.gravity||.5,.1,2),coinScore:config.scoring?.coin??5,stompScore:config.scoring?.stomp??15,
    };
    buildCourse(s);
    return s;
  },
  audio:arcadeAudio,
  spawnEntity(s) {
    const t=s.platforms.find(t=>t.x>s.player.x+95 && !t.checkpoint && t.kind==='grass');
    if(t) s.enemies.push({x:t.x+t.w/2,y:t.y-25,w:29,h:25,base:t.x+t.w/2,range:32,speed:1.4});
  },
  update(s,input) {
    if(s.over || (!s.frame && !(input.left||input.right||input.jump))) return;
    s.frame++; s.clock++;
    tickFx(s);
    const p=s.player;
    const dx=Number(!!input.right)-Number(!!input.left);
    if(dx) p.face=dx;
    p.vx=dx*p.speed;
    p.x=clamp(p.x+p.vx,0,s.finish+45);
    for(const tile of s.platforms) {
      if(tile.kind==='lift') tile.y=tile.base+Math.sin((s.clock+(tile.phase||0))*.035)*27;
      if(tile.crack>0 && ++tile.crack>=160) tile.crack=0;
    }
    if(input.jump && !s.held) p.buffer=7;
    s.held=!!input.jump;
    if(p.ground>=0) {
      const t=s.platforms[p.ground];
      if(p.x+p.w>t.x && p.x<t.x+t.w && t.crack<(t.hold || 32)) {
        p.y=t.y-p.h; p.jumps=s.maxJumps; p.coyote=6;
      } else p.ground=-1;
    } else if(p.coyote && --p.coyote===0) p.jumps=Math.min(p.jumps,s.maxJumps-1);
    if(p.buffer>0) {
      // Reserve buffered presses just before landing if the air jump was spent.
      if(!p.jumps && s.airStep) { p.jumps=1; s.airStep=false; }
      if(p.jumps>0) { hop(s,s.jumpForce); relayEvent(s,'jump'); }
      else p.buffer--;
    }
    if(!s.reducedMotion) {
      s.trail ??= [];
      if(p.ground<0) s.trail.push({x:p.x+14,y:p.y+16});
      if(s.trail.length>12 || p.ground>=0) s.trail.shift();
    }
    const oldFeet=p.y+p.h;
    p.vy=Math.min(15,p.vy+s.gravity);
    p.y+=p.vy;
    // Keep the character below the HUD without stealing airtime on high jumps.
    if(p.y<46) p.y=46;
    if(p.vy>=0) for(const [i,t] of s.platforms.entries()) {
      if(t.crack>=(t.hold || 32) || p.x+p.w<=t.x || p.x>=t.x+t.w || oldFeet>t.y+1 || p.y+p.h<t.y) continue;
      if(!s.reducedMotion && p.ground<0 && p.vy>3) {
        const x=clamp(p.x+14,t.x+2,t.x+t.w-2);
        for(let n=0;n<8;n++) s.fx.push({x,y:t.y-2,dx:(n%2?1:-1)*(1+n*.27),
          dy:-.3-(n%3)*.56,color:t.extend && x<t.x+t.extend?'#ffcb60':'#f5ffcf',life:10+n});
      }
      p.y=t.y-p.h; p.vy=0; p.ground=i; p.jumps=s.maxJumps;
      if(t.kind==='crumble' && !t.crack) t.crack=1;
      if(t.kind==='spring' && Math.abs(p.x+14-t.x-(t.w+(t.extend||0))/2)<25) {
        s.bounce={level:s.level,platform:i,frame:s.frame};
        t.pressed=s.frame;
        hop(s,s.jumpForce*((t.power||118)/100));
      }
      if(t.checkpoint && s.checkpoint<i) {
        s.checkpoint=i; relayEvent(s,'flag'); s.sound='onPickup';
        sparks(s,t.x+(t.extend||0)+19,t.y-55,'#72ffba');
      }
      break;
    }
    for(const e of s.enemies) {
      e.x=e.base+Math.sin(s.clock*e.speed/e.range)*e.range;
      if(!hit(p,e)) continue;
      if(p.vy>0 && oldFeet<=e.y+8) {
        e.dead=true; s.score+=s.stompScore;
        p.jumps=s.maxJumps; hop(s,s.jumpForce*.82); s.sound='onHit'; relayEvent(s,'stomp');
        sparks(s,e.x+14,e.y+10,'#ff83a3',14);
      } else if(!s.hurt && !p.invincible) { fall(s); return; }
    }
    s.enemies=s.enemies.filter(e=>!e.dead);
    for(const coin of s.coins) {
      if(Math.hypot(p.x+14-coin.x,p.y+16-coin.y)>coin.r+17) continue;
      coin.dead=true; relayEvent(s,'gem');
      s.score+=s.coinScore*(coin.bonus?3:1);
      s.sound='onPickup';
      sparks(s,coin.x,coin.y,'#ffed73');
    }
    s.coins=s.coins.filter(c=>!c.dead);
    if(p.y>s.H+25) { fall(s); return; }
    s.camX=clamp(p.x-190,0,s.finish-532);
    if(p.x+14>=s.finish && p.ground===s.platforms.length-1) {
      s.score+=s.coins.length?50:150;
      if(s.level===3) s.over=s.won=s.solved=true;
      else {
        s.level++; p.hp=Math.min(s.maxHp,p.hp+1);
        buildCourse(s); s.sound='onWin';
      }
    }
  },
  render(s,c,tr=v=>v) {
    c.save(); pushScene(s,c);
    highlands(c,s.camX,s.reducedMotion?0:s.frame,s.level-1);
    c.translate(-s.camX,0);
    for(const [i,t] of s.platforms.entries()) {
      if(t.x+t.w>=s.camX-12 && t.x<s.camX+652) drawIsland(c,t,s.checkpoint===i,s.frame,s.reducedMotion);
    }
    if(!s.reducedMotion && s.trail) {
      for(let i=0;i<s.trail.length;i+=2) {
        const dot=s.trail[i];
        disc(c,dot.x,dot.y,1+i*.28,'#fff3bead');
        disc(c,dot.x,dot.y,.6+i*.15,'#ff813a');
      }
    }
    for(const item of s.coins) jewel(c,item.x,item.y+Math.sin(s.frame*.075+item.x)*4,item.r,item.bonus?'#ff6591':'#ffba2b');
    for(const e of s.enemies) {
      const x=e.x+14,y=e.y+13;
      poly(c,'#532b49',x-15,y-2,x-18,y-16,x,y-9,x+18,y-16,x+15,y-2);
      panel(c,x-16,y-10,32,22,'#482743',10);
      panel(c,x-13,y-8,26,14,'#b9446b',7);
      for(const k of [-1,1]) disc(c,x+k*6,y-1,3,'#fff9a7');
    }
    if(s.airStep) {
      const x=s.player.x+14,y=s.player.y+36;
      poly(c,'#a3ffdf',x-17,y-4,x,y,x+17,y-4,x+9,y+3,x,y+4,x-9,y+3);
    }
    if(s.hurt%8<5) cloudCat(c,s.player,s.frame,cueStrength(s,'actorDelay'));
    drawFx(c,s);
    c.restore();
    meters(c,s,'0'+s.level+'   /   '+tr(s.name)+'     '+String(s.score).padStart(5,'0'),
      '◆  '+(s.total-s.coins.length)+' / '+s.total,s.player.x/s.finish);
    banner(c,s,tr,!s.frame?tr('空格二段跳 · 跟随宝石穿过鸟居'):null);
  },
});

function drawIsland(c,t,active,frame,reduced) {
  if(t.crack>=(t.hold || 32)) {
    c.save(); c.setLineDash([5,6]); c.strokeStyle='#ffe4a2a8'; c.lineWidth=2;
    c.strokeRect(t.x,t.y,t.w,8); c.restore();
    return;
  }
  c.save(); c.translate(Math.round(t.x)+(t.crack && !reduced?Math.sin(frame)*2:0),Math.round(t.y));
  const w=t.w;
  const special=t.kind==='lift'||t.kind==='spring';
  const top=special?'#76f5ff':t.crack?'#ff6840':t.kind==='crumble'?'#ffc147':'#b7ed79';
  poly(c,'#213758',0,0,w,0,w-6,30,w*.82,54,w*.68,45,w*.5,76,w*.31,51,19,47,3,23);
  for(let x=8;x<w-19;x+=20) {
    const h=30+Math.cos(x*27)*14;
    poly(c,'#3b5171',x,5,x+21,6,x+15,h,x+6,h+7);
    poly(c,'#637685',x,5,x+8,5,x+6,h+7);
    if(x%3===0) {
      c.fillStyle='#257668'; c.fillRect(x,8,3,h+14);
      disc(c,x+3,h+12,5,'#54ba78');
      disc(c,x-2,h+21,4,'#257668');
    }
  }
  panel(c,-3,-3,w+6,17,'#135254',5);
  panel(c,-3,-4,w+6,11,top,5);
  for(let x=6;x<w-12;x+=18) {
    poly(c,top,x,-2,x+3,-10,x+5,-3,x+10,-6,x+8,0);
    if(x%5===0) disc(c,x+6,-8,3,'#fff4ac');
  }
  if(t.kind==='lift') {
    const y=t.base-t.y;
    for(const x of [8,w-8]) {
      panel(c,x-2,y-27,4,54,'#114761',2);
      for(const end of [-27,27]) disc(c,x,y+end,3,'#9effff');
      disc(c,x,2,5,'#f7fffb');
    }
    label(c,'▲   ▼',w/2,19,11,'#84ffff');
  }
  if(t.extend) {
    const span=t.extend;
    panel(c,-2,-4,span+2,11,'#ffa14d',4);
    for(let x=5;x<span-3;x+=9) {
      poly(c,'#ffdd88',x,4,x+3,-2,x+6,-2,x+3,4);
    }
    poly(c,'#86502e',1,10,span,10,span,14,6,14);
    for(const x of [2,span-5]) panel(c,x,6,4,12,'#ffad55',1);
  }
  if(t.kind==='spring') {
    const x=(w+(t.extend||0))/2, age=frame-t.pressed;
    const h=!reduced && age<14 ? 11+Math.sin(age*.46)*6 : 11;
    panel(c,x-24,0,48,6,'#79372e',3);
    for(let i=-1;i<=1;i++) panel(c,x+i*14-3,-h,6,h,'#fff9aa',2);
    panel(c,x-24,-h-2,48,6,'#ff7324',3);
    poly(c,'#fff5ae',x-8,-21,x,-28,x+8,-21,x+8,-17,x,-23,x-8,-17);
  }
  if(t.kind==='crumble') {
    panel(c,8,17,w-16,5,'#412a3b',2);
    panel(c,8,17,(w-16)*(1-t.crack/(t.hold || 32)),5,'#ffcb5c',2);
  }
  if(t.kind==='crumble') for(let x=10;x<w;x+=24) poly(c,'#8f4031',x,0,x+6,6,x+3,9,x+12,17,x+7,8,x+9,5);
  if(t.checkpoint) {
    c.save(); c.translate(t.extend||0,0);
    panel(c,15,-68,4,68,'#382947');
    poly(c,active?'#0bd6aa':'#f96242',18,-68,55,-56,18,-45);
    disc(c,17,-70,4,'#ffea81');
    c.restore();
  }
  if(t.kind==='flag') {
    for(const x of [116,176]) {
      panel(c,x,-97,10,96,'#932f3a',1); panel(c,x,-99,6,85,'#ed5531',1);
    }
    panel(c,92,-86,118,7,'#a63229',1);
    poly(c,'#24233e',84,-114,111,-106,189,-106,218,-114,207,-99,95,-99);
    panel(c,98,-100,106,7,'#f57439',1);
    jewel(c,151,-69,13,'#ffe060');
  }
  c.restore();
}

function cloudCat(c,p,frame,pose) {
  c.save(); c.translate(Math.round(p.x+14),Math.round(p.y+16)); c.scale(p.face,1);
  c.rotate(-.17*pose);
  const ink='#45273b', white='#fff6df', fur='#f89840';
  const stride=p.ground<0?3:p.vx?Math.sin(frame*.38)*3:0;
  c.beginPath(); c.moveTo(-4,7); c.quadraticCurveTo(-19,14,-22,-3+stride-pose*14);
  c.lineCap='round'; c.strokeStyle=ink; c.lineWidth=9; c.stroke();
  c.strokeStyle=fur; c.lineWidth=5; c.stroke();
  for(const d of [-1,1]) panel(c,d*(6+stride)-4,9,9,7,ink,3);
  panel(c,-10,-4,21,18,ink); panel(c,-8,-4,17,15,white);
  poly(c,ink,-14,-1,-14,-21,-4,-15,4,-15,13,-21,15,-2,9,4,-7,4);
  poly(c,white,-12,-2,-12,-17,-5,-12,5,-12,11,-17,13,-3,8,2,-7,2);
  poly(c,fur,-12,-17,-4,-12,-8,-7,-12,-7, -12,-17);
  disc(c,-3,-5,2,ink); disc(c,9,-5,2,ink); disc(c,4,-2,1.5,'#c0525e');
  poly(c,'#ec4026',-8,3,-29-6*pose,stride-11*pose,-24,4+stride-10*pose,-27-6*pose,7+stride-11*pose,-9,7);
  panel(c,-11,2,22,5,'#fe6521',2);
  c.restore();
}
