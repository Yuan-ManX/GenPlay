import { cueStrength, pushScene } from './resonance.js';
import { phasePoint } from './phaseGrid.js';
import { disc, glow, panel, poly, label, banner } from './arcade.js';

const islandSkies={
  dusk:['#191738','#6f446e','#ff9460','#ffcf83','#663960','#221e41','#10182e','#ffedaa'],
  tide:['#071639','#0e4266','#33baba','#bbfcdc','#215981','#0d405d','#081735','#ecfff0'],
  frost:['#101332','#30315c','#667ad5','#efa4cf','#495992','#242960','#0d1030','#fffaf6'],
};

export function islandView(view) {
  if (!view || !Object.hasOwn(islandSkies,view.sky)) return null;
  const between=(n,min,max,fallback)=>Number.isFinite(n) ? Math.max(min,Math.min(max,n)) : fallback;
  return {sky:view.sky,yaw:between(view.yaw,-32,32,19),pitch:between(view.pitch,32,60,39),
    move:['follow','still'].includes(view.move) ? view.move : 'glide'};
}

// The floor is the z=0 plane. Invert the same transform for touch and drag.
// The live camera stays fixed, even when a replay has a moving shot.
export function islandCamera({yaw,pitch,zoom=1,focusX=320,focusY=214}) {
  const a=yaw*Math.PI/180,b=pitch*Math.PI/180;
  const u=Math.cos(a),v=Math.sin(a),h=Math.sin(b),k=Math.cos(b);
  const scale=zoom*Math.min(594/(576*u+310*Math.abs(v)),272/((576*Math.abs(v)+310*u)*h));
  const cx=320+(focusX-320)*(1-1/zoom),cy=214+(focusY-214)*(1-1/zoom);
  function point(x,y,z=0) {
    return [320+((x-cx)*u-(y-cy)*v)*scale,
      211+(((x-cx)*v+(y-cy)*u)*h-z*k)*scale];
  }
  function floor(x,y) {
    const dx=(x-320)/scale,dy=(y-211)/scale/h;
    return [cx+dx*u+dy*v,cy-dx*v+dy*u];
  }
  return {point,floor,scale,h,depth:(x,y)=>x*v+y*u,left:v<0};
}

function paintSky(c,p,t) {
  const [night,mid,haze,fire,far,near,sea,sun]=p;
  const g=c.createLinearGradient(0,0,0,400);
  for(const [at,col] of [[0,night],[.22,mid],[.42,haze],[.5,fire],[.64,far],[1,sea]]) g.addColorStop(at,col);
  c.fillStyle=g; c.fillRect(0,0,640,400);
  glow(c,110,123,146,fire+'bd');
  disc(c,110,123,35,sun);
  for(let i=0;i<68;i++) {
    const x=(i*397+38)%640,y=(i*i*37+11)%125;
    const r=i%9===0 ? 1.2 : .6;
    disc(c,x,y,r,'#ffffffab');
    if (r>1) { c.fillStyle='#fffadcaa'; c.fillRect(x-.4,y-3,1,6); c.fillRect(x-3,y-.4,6,1); }
  }
  for(let i=0;i<22;i++) {
    const x=(i*281+t*.07)%868-114,y=87+i*67%99;
    poly(c,sun+'54',x-71,y,x-26,y-2,x-12,y-6,x+4,y-6,x+14,y-2,x+40,y-1,x+62,y,x,y+2);
  }
  for (let j=0;j<3;j++) {
    const color=[far,near,sea][j];
    for (let i=-1;i<12;i++) {
      const x=i*67+j*28, y=169+j*49+Math.cos(i*89+j)*21;
      poly(c,color,x-105,y+94,x-28,y+18,x-10,y+12,x,y,x+70,y+66,x+110,y+110,x+108,400,x-105,400);
      poly(c,sun+'26',x,y,x+27,y+25,x+10,y+15,x+18,y+35,x-6,y+11);
    }
  }
  const fog=c.createLinearGradient(0,224,0,364);
  fog.addColorStop(0,haze+'00'); fog.addColorStop(.5,haze+'4d'); fog.addColorStop(1,sea+'00');
  c.fillStyle=fog; c.fillRect(0,224,640,155);
  for (const [x,y,k] of [[579,118,.95],[38,208,.65],[525,306,.34],[135,299,.43],[615,266,.28]]) {
    c.save(); c.translate(x,y+Math.sin(t*.018+x)*2); c.scale(k,k);
    poly(c,near,-37,1,-11,28,-8,45,2,58,24,23,24,14,34,0);
    poly(c,sea,0,2,7,18,2,58,17,31,25,23,25,16,36,0);
    poly(c,mid,-38,1,0,-10,38,1,3,9);
    for (const [dx,height] of [[-16,23],[0,51],[16,32]]) {
      c.fillStyle=near; c.fillRect(dx-5,-height,10,height);
      c.fillStyle=sea; c.fillRect(dx,-height,5,height);
      poly(c,near,dx-9,-height,dx,-height-17,dx+9,-height);
      c.fillStyle=sun;c.fillRect(dx-2,-height+6,2,5);
    }
    c.fillStyle='#afffff73';c.fillRect(-18,5,5,64); c.fillRect(-10,7,2,41);
    c.restore();
  }
  for (let i=0;i<38;i++) {
    const x=(i*157+13)%640,y=398-(i*i*31+i*19+t*.16)%230;
    if(i%3===0) glow(c,x,y,9,fire+'a6');
    disc(c,x,y,i%3===0?1.4:.8,sun);
  }
}

export function drawIsland(s,c,tr) {
  c.save(); pushScene(s,c);
  const cam=islandCamera(s.shot || s.diorama);
  const {point:P,scale:k,h}=cam;
  const t=s.reducedMotion?0:s.frame;
  const amber='#ffae42',blue='#52edff',phase=s.phase==='A'?amber:blue;
  const stone=['#678998','#37526a','#263850'];
  const dark=['#35445e','#192b44','#112033'];
  const gold=['#ffdf85','#c07a3c','#784035'];
  const jade=['#76ffdf','#22cbb7','#10768a'];
  const lava=['#ffb63e','#ff641d','#b73426'];
  const sign=cam.left?-1:1;
  const queue=[];
  const actor=(x,y,draw,wall=false)=>queue.push({d:cam.depth(x,y),x,y,draw,wall});
  const face=(color,...corners)=>poly(c,color,...corners.flat());
  function box(x,y,z,w,l,height,colors) {
    const a=x-w/2,b=x+w/2,d=y-l/2,f=y+l/2,top=z+height;
    const side=cam.left?a:b;
    const A=P(a,d,top),B=P(b,d,top),C=P(b,f,top),D=P(a,f,top);
    if (height) {
      face(colors[1],D,C,P(b,f,z),P(a,f,z));
      face(colors[2],P(side,d,top),P(side,f,top),P(side,f,z),P(side,d,z));
    }
    face(colors[0],A,B,C,D);
  }
  function disk(x,y,z,r,color,stroke=0) {
    c.beginPath(); c.ellipse(...P(x,y,z),r*k,r*k*h,0,0,Math.PI*2);
    if (stroke) { c.strokeStyle=color;c.lineWidth=stroke*k;c.stroke(); }
    else {c.fillStyle=color;c.fill();}
  }
  function line(a,b,col,width) {
    c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=col;c.lineWidth=k*width;c.stroke();
  }
  function diamond(x,y,z,r,color) {
    face(color,P(x-r,y,z),P(x,y-r,z),P(x+r,y,z),P(x,y+r,z));
  }
  paintSky(c,islandSkies[s.diorama.sky],t);
  const tiles=Array.from({length:45},(_,i)=>({...phasePoint(i),i}));
  tiles.sort((a,b)=>cam.depth(a.x,a.y)-cam.depth(b.x,b.y));
  for (const {x,y,i} of tiles) {
    const edge=y===338 || x===(cam.left ? 64:576);
    if (edge) {
      const length=39+(i*31%26);
      box(x,y,-length,63,61,length-7,dark);
      const f=y+31,a=x+32*sign;
      face('#101934',P(x-31,f,-length),P(x+29,f,-length),P(x+14,f,-length-17));
      for(let j=0;j<4;j++) {
        const u=x+16*j-24,v=y+15*j-22;
        const z=-(26+(j*23+i*17)%33);
        const col=j%2?'#283553':'#344466';
        if(y===338) face(col,P(u-8,f,-14),P(u+7,f,-16),P(u+5,f,z),P(u-6,f,z-6));
        if(x===(cam.left ? 64:576)) face(col,P(a,v-7,-11),P(a,v+7,-11),P(a,v+5,z-2),P(a,v-3,z));
      }
      box(x,y,-18,64,62,3,['#263853','#9e6653','#6c4641']);
    }
    const grass=s.diorama.sky==='frost'?['#84aabc','#476083','#353f65']:['#53aa94','#287579','#174e63'];
    box(x,y,-15,64,62,12,grass);
    const cap=s.diorama.sky==='frost' ? ['#a4bace','#a8c3d6','#95b2cd'] : ['#75c1a0','#7ec9a6','#69b79c'];
    box(x,y,-5,62,60,5,[cap[i*13%3],grass[1],grass[2]]);
    box(x,y,0,54,52,0,['#16446716']);
    for(let j=0;j<4;j++) {
      const u=x+(i*73+j*21)%54-27,v=y+(i*33+j*39)%54-27;
      box(u,v,0,3+j,3,0,[j%2?'#d9ffd148':'#25497024']);
    }
    if (edge && i%3!==1) {
      const u=x+(y===338 ? (i%2?17:-18):28*sign),v=y+(y===338 ? 27:8);
      for (let j=-2;j<=2;j++) box(u+j*2,v,-9-j*2,4,4,14+j,['#abe784','#529874','#32755c']);
    }
  }
  for(const b of s.blocks) {
    const x=b.x+25,y=b.y+24;
    face('#1337495c',P(x-26,y+22),P(x+20,y-25),P(x+39,y-14),P(x+39,y+34),P(x-10,y+34));
    actor(x,y,()=>{
      const moss=(x+y)%7<4;
      box(x,y,0,54,52,7,dark);
      box(x,y,7,47,46,23,stone);
      box(x,y,15,48,47,2,dark);
      box(x,y,30,52,50,6,['#77959e','#486575','#304560']);
      box(x,y,36,43,41,1,['#587384','#a9b7ac','#a9b7ac']);
      diamond(x,y,37,13,'#90b7b0');diamond(x,y,37,10,'#385570');diamond(x,y,37,4,'#c9d2af');
      if (moss) {
        box(x-13,y-12,36,25,19,3,['#bace68','#73935b','#37625a']);
        for(let i=0;i<4;i++) box(x-21+i*6,y-12+i%2*8,39,4,4,6+i%3*3,['#e3f793','#93bd51','#588567']);
      }
      box(x,y+24,12,9,3,15,gold);
    },true);
  }
  for (const {x,y} of s.switches) {
    disk(x,y,0,26,'#18435a');disk(x,y,1,23,'#061f37');disk(x,y,2,20,phase,3);
    face(amber,P(x-11,y-2,3),P(x+11,y-2,3),P(x,y-16,3));
    face(blue,P(x-11,y+2,3),P(x+11,y+2,3),P(x,y+16,3));
  }
  if (s.wave) disk(s.origin.x,s.origin.y,1,(27-s.wave)*5,phase+Math.round(s.wave*9).toString(16).padStart(2,'0'),3);
  for(const gate of s.gates) {
    const tint=gate.phase==='A'?amber:blue,open=gate.phase===s.phase;
    const x=gate.x+25,y=gate.y+24,z=open?1:35;
    box(x,y,0,52,50,0,[open?tint+'66':'#132840']);
    actor(x,y,()=>{
      if (!open) {
        box(x,y,1,48,46,34,[tint+'bd',tint+'c8',tint+'94']);
        for(let i=-2;i<=2;i++) line(P(x+i*9,y+23,2),P(x+i*9,y+23,34),tint,3);
      }
      for (const a of [-22,22]) for(const b of [-21,21]) {
        box(x+a,y+b,0,7,7,z+2,dark);
        box(x+a,y+b,z+2,8,8,3,[tint,tint,'#ffffff']);
      }
      disk(x,y,z+1,14,'#0a233b');disk(x,y,z+1,14,tint,2);
      if (gate.phase==='A') face(tint,P(x-9,y+6,z+2),P(x+9,y+6,z+2),P(x,y-9,z+2));
      else diamond(x,y,z+2,9,tint);
    },!open);
  }
  if(s.showPath && s.guideKey && s.trail) for (let i=1;i<s.trail.length;i++) {
    const a=phasePoint(s.trail[i-1].cell),b=phasePoint(s.trail[i].cell);
    const tint=s.trail[i-1].phase==='A'?amber:blue;
    for(let j=2;j<=6;j+=2) {
      const x=a.x+(b.x-a.x)*j/8,y=a.y+(b.y-a.y)*j/8;
      disk(x,y,3,5,'#1d2f49');disk(x,y,3,3,tint);
    }
  }
  const exit=s.exit,open=!s.coins.length;
  actor(exit.x,exit.y,()=>{
    const {x,y}=exit;
    disk(x,y,1,27,'#142940');disk(x,y,1,24,open?'#fffaa9':'#98bebd',3);
    for (const a of [-1,1]) {
      box(x+a*22,y,0,11,16,33,stone);
      box(x+a*22,y,25,13,18,5,gold);
    }
    const [u,v]=P(x,y,28);
    glow(c,u,v,k*54,open?'#fcff84':'#53dbee96');
    for(let j=0;j<4;j++) {
      c.beginPath();c.ellipse(u,v,(24-j*3)*k,(27-j*3)*k,0,0,Math.PI*2);
      c.fillStyle=(open?['#feffb4','#ff9e37','#fff9b2','#ffdb65']:['#213755','#89dad2','#265573','#112841'])[j];c.fill();
    }
    if(open) label(c,'➜',u,v,22*k,'#434350');
    else {
      c.lineWidth=3*k;c.strokeStyle='#bce3d8';c.beginPath();c.arc(u,v-2*k,5*k,Math.PI,2*Math.PI);c.stroke();
      panel(c,u-8*k,v-2*k,16*k,10*k,'#c6ece3',2);
    }
  });
  for(const {x,y,phase:seed} of s.coins) {
    disk(x,y,0,12,'#274a6077');
    actor(x,y,()=>{
      const z=23+Math.sin(t*.07+seed)*4;
      glow(c,...P(x,y,z),34*k,'#ffdb52f6');
      const crown=P(x,y,z+19),base=P(x,y,z-16);
      for(let i=0;i<6;i++) {
        const angle=i*Math.PI/3+t*.035;
        const q=a=>P(x+13*Math.cos(a),y+13*Math.sin(a),z);
        if(cam.depth(Math.cos(angle+.5236),Math.sin(angle+.5236))<0) continue;
        const a=q(angle),b=q(angle+Math.PI/3);
        face(i%2?'#ffef74':'#fffcd1',crown,a,b);
        face(i%2?'#ff9b18':'#ffc02f',base,b,a);
      }
      disc(c,...crown,2*k,'#fff');
    });
  }
  for(const e of s.enemies) {
    const {x,y}=e;
    if(!e.stun && e.type!=='!') {
      const horizontal=e.type==='-';
      const dx=horizontal?Math.min(116,e.cx-42,598-e.cx):0;
      const dy=horizontal?0:Math.min(100,e.cy-64,361-e.cy);
      line(P(e.cx-dx,e.cy-dy,1),P(e.cx+dx,e.cy+dy,1),'#8628466e',3);
      for(const side of [-1,1]) disk(e.cx+side*dx,e.cy+side*dy,1,4,'#ff7975');
    }
    if(!e.stun && e.type==='!' && e.age%150>=76 && e.age%150<110)
      line(P(x,y,1),P(x+e.dx*175,y+e.dy*175,1),'#ff4243bc',10);
    disk(x,y,0,17,'#321d4588');
    actor(x,y,()=>{
      const z=17+Math.sin(t*.1+x)*3;
      const armor=e.stun?stone:e.type==='!'?lava:['#ff8990','#dc3956','#8e2954'];
      glow(c,...P(x,y,z),32*k,e.stun?'#c8ffcb7a':'#ff393aaa');
      box(x,y,z-10,18,15,6,dark);box(x,y,z-5,28,20,16,armor);
      box(x,y+11,z-3,22,3,10,dark);
      box(x,y+13,z,8,2,5,['#fff','#fff9aa','#fff']);
      for(const a of [-1,1]) box(x+a*13,y,z+7,5,9,10,armor);
      label(c,e.stun?'✦':e.type,...P(x,y,z+19),17*k,'#fff6ca');
    });
  }
  const hero=s.player,x=hero.x+12,y=hero.y+12;
  disk(x,y,0,18,'#08263b7d'); disk(x,y,1,19,s.dash?'#fff5be':'#cafff3',2);
  actor(x,y,()=>{
    const z=(s.target || s.dash ? Math.abs(Math.sin(t*.27))*4 : 0)+8*cueStrength(s,'actorDelay');
    const suit=s.hurt%8>4 ? lava : jade;
    const dir=hero.dx<0?-1:1;
    glow(c,...P(x,y,18),34*k,'#55fff896');
    for (const j of [-1,1]) box(x+6*j,y+j*z,z,8,11,8,dark);
    box(x,y,7+z,21,16,14,suit);
    box(x-dir*18,y-6,z+14,24,8,5,lava);
    box(x-dir*30,y-6,z+10+Math.sin(t*.15)*3,9,8,7,lava);
    box(x,y,z+18,25,20,6,lava);
    box(x,y,z+24,29,24,19,suit);
    box(x,y,z+43,21,17,4,suit);
    box(x,y+12,z+26,24,4,13,dark);
    for(const j of [-1,1]) box(x+dir*2+j*5,y+15,z+29,3,2,6,['#fff','#fff9bb','#fff']);
    box(x,y+9,z+40,8,4,5,gold);
  });
  // Fade only foreground obstacles which would hide the explorer.
  const heroDepth=cam.depth(x,y), [px,py]=P(x,y,17);
  for(const item of queue.sort((a,b)=>a.d-b.d)) {
    if (item.wall && item.d>heroDepth) {
      const [bx,by]=P(item.x,item.y,30);
      const fade=Math.max(Math.abs(bx-px)/(49*k),Math.abs(by-py)/(45*k));
      c.globalAlpha=.36+.64*Math.min(1,Math.max(0,(fade-.55)/.45));
    }
    item.draw();
    c.globalAlpha=1;
  }
  for(const f of s.fx) disc(c,...P(f.x,f.y,25-f.life),f.life*.14*k,f.life>14?'#ffffdc':f.color);
  if (s.flicker>0) { c.fillStyle='#ff43302b'; c.fillRect(0,0,640,400); }
  c.restore();
  panel(c,13,12,178,31,'#0d172cdc',10);
  label(c,'0'+s.level+' / 0'+s.phaseRooms.length,28,28,13,'#fff6d5','left');
  label(c,'♥ '+hero.hp,100,28,14,'#ff8694');
  label(c,'◆ '+(s.total-s.coins.length)+' / '+s.total,155,28,13,'#ffdb66');
  panel(c,268,12,104,31,'#0d172cdc',10);
  label(c,(s.phase==='A'?'▲  ':'◆  ')+tr(s.phase==='A'?'琥珀':'潮汐'),320,28,13,phase,'center',94);
  disc(c,447,27,15,s.showPath?phase:'#0d172cdc');
  label(c,'?',447,27,16,s.showPath?'#101a26':'#e5f8ff');
  panel(c,479,12,147,31,'#0d172cdc',10);
  label(c,tr('冲刺')+'   '+(s.cooldown ? (s.cooldown/60).toFixed(1)+' s':'✓'),552,25,12,'#d2fff1','center',130);
  panel(c,493,36,119*(1-s.cooldown/62),2,'#68f9dd',1);
  banner(c,s,tr,!s.frame?tr('踩换相台切换门 · H 或 ? 查看路线'):null);
}
