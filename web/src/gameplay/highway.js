import { disc, poly, glow, label, panel, banner } from './arcade.js';

const highwaySkies={
  sunset:['#241b4f','#c5466a','#ff9355','#ffeb9e','#79365d','#371e48','#1a1636','#64fff1'],
  lagoon:['#083b68','#167b9e','#61dabe','#f7ffbf','#1a6c86','#164568','#0c2040','#f8ff80'],
  midnight:['#061026','#233489','#9160d4','#ffd2ed','#393769','#22244e','#0d1430','#5bfff7'],
};

function highwayScale(y) {
  const t=(y+30)/400;
  return .095+.905*(.22*t+.78*t*t);
}

function roadCenter(s,k) {
  if (s.reduced) return 320;
  const t=s.frame*.008;
  return 320+(61*Math.sin(t)+18*Math.sin(t*2.3))*(1-k)**2;
}

export function highwayPoint(s,lane,y) {
  const k=highwayScale(y);
  return [roadCenter(s,k)+((lane+.5)/s.lanes-.5)*564*k,132+k*213,k];
}

function raceSky(s,c,p,t) {
  const [top,mid,low,sun,far,near,base,accent]=p;
  const offset=Math.round((roadCenter(s,.1)-320)*.65);
  const gradient=c.createLinearGradient(0,0,0,167);
  gradient.addColorStop(0,top);gradient.addColorStop(.54,mid);
  gradient.addColorStop(.84,low);gradient.addColorStop(1,sun);
  c.fillStyle=gradient;c.fillRect(0,0,640,400);
  const sx=340+offset;
  glow(c,sx,104,132,sun+'a8');
  c.save();
  c.beginPath();c.arc(sx,106,55,0,Math.PI*2);c.clip();
  const orb=c.createLinearGradient(0,54,0,151);
  orb.addColorStop(0,'#fffdd2');orb.addColorStop(.52,sun);orb.addColorStop(1,'#ff997c');
  c.fillStyle=orb;c.fillRect(sx-57,48,114,51);
  for(let i=0;i<7;i++) c.fillRect(sx-57,100+i*8,114,7-i*.78);
  c.restore();
  for(let i=0;i<54;i++) {
    const x=(i*277+offset+700)%700,y=i*i*37%90;
    if (Math.abs(x-sx)>57) disc(c,x,y,.45+i%3*.25,'#ffefe397');
  }
  for(let i=0;i<15;i++) {
    const x=(i*213+t*.06)%840-100,y=51+i*37%82;
    poly(c,sun+'42',x-64,y,x-16,y-2,x-9,y-5,x+18,y-5,x+37,y-1,x+65,y);
  }
  for (let n=0;n<2;n++) {
    for (let i=-1;i<13;i++) {
      const x=i*66+offset-40,y=129+n*18+18*Math.cos(i*151+n*5);
      poly(c,n?near:far,x-100,197,x-14,y+12,x,y,x+13,y+4,x+68,197);
      poly(c,low+'59',x,y,x+13,y+4,x+38,155,x+9,y+11,x+6,y+6);
    }
  }
  // Towers are anchored to the horizon. The foreground scrolls separately.
  for (const side of [-1,1]) for (let j=0;j<2;j++) {
    let x=320+offset+side*(70+j*54);
    for (let i=0;i<16;i++) {
      const n=i*67+j*233+(side+1)*61;
      const w=11+n%19;
      const y=136-(n*13%47+4)*Math.min(1.85,.35+i*.18)-j*7;
      const color=j?base:near;
      c.fillStyle=color;c.fillRect(x,y,w,200-y);
      if (i%3===2) {
        c.fillRect(x+w*.24,y-6,w*.6,7);c.fillRect(x+w*.5,y-19,1,15);
        disc(c,x+w*.5,y-19,1.2,'#ff999a');
      }
      c.fillStyle=low+'58';c.fillRect(side===1?x:x+w-2,y,2,171-y);
      for(let a=0;a<6;a++) for(let b=0;b<3;b++) {
        if ((n+a*13+b*7)%5>1 || y+a*8>155) continue;
        c.fillStyle=(b+a)%3?sun+'8c':accent+'88';c.fillRect(x+3+b*w*.24,y+5+a*8,w*.15,2);
      }
      x+=side*(w+2);
    }
  }
  const water=c.createLinearGradient(0,153,0,270);
  water.addColorStop(0,low);water.addColorStop(.17,near);water.addColorStop(1,base);
  c.fillStyle=water;c.fillRect(0,153,640,247);
  for(let i=0;i<72;i++) {
    c.fillStyle=i%3?low+'59':accent+'8c';c.fillRect((i*313+offset)%640,154+i*23%57,4+i%12*2,1);
  }
}

function highwayPalm(c,x,y,k,color,flip) {
  c.save();c.translate(x,y);c.scale(flip*k,k);
  poly(c,color,-5,0,4,0,-3,-47,1,-104,-4,-106,-9,-49);
  c.translate(0,-102);
  for(const [angle,size] of [[-1.72,.82],[-1.21,1.05],[-.54,.99],[.21,.93],[.78,1.12],[1.42,1.03],[1.94,.68]]) {
    c.save();c.rotate(angle);c.scale(size,size);
    poly(c,color,0,0,2,-14,10,-25,25,-31,39,-28,51,-19,35,-23,37,-18,28,-23,22,-22,25,-17,16,-20,11,-16,14,-13,7,-10);
    c.restore();
  }
  c.restore();
}

function drawTarmac(s,c,p,t) {
  const [,mid,low,sun,,near,base,accent]=p;
  // Quads spread apart nonlinearly as they approach the camera.
  function band(a,b,left,right,color) {
    const y=132+a*213,end=132+b*213+.65;
    const x=roadCenter(s,a),u=roadCenter(s,b);
    poly(c,color,x+left*a,y,x+right*a,y,u+right*b,end,u+left*b,end);
  }
  const scroll=t*s.obstacleSpeed;
  const block=40;
  for(let i=-1;i<13;i++) {
    const a=highwayScale(Math.max(-30,i*block-30+scroll%block));
    const b=highwayScale((i+1)*block-30+scroll%block);
    const stripe=(i-Math.floor(scroll/block))&1;
    band(a,b,-358,358,'#171930');
    band(a,b,-287,287,stripe?'#29293e':'#27263c');
    if (s.course && s.charge===3) band(a,b,-280,280,accent+'12');
    for (const side of [-1,1]) {
      band(a,b,side*266,side*288,stripe?'#ff7241':'#ffd7a2');
      band(a,b,side*257,side*261,'#f8e8cb');
      band(a,b,side*289,side*345,near);
      band(a,b,side*308,side*313,stripe?accent:low);
      band(a,b,side*344,side*370,stripe?'#613758':base);
      band(a,b,side*345,side*351,side<0?accent:'#ff8680');
    }
    for(let l=1;l<s.lanes;l++) {
      const x=564*(l/s.lanes-.5);
      if(stripe) band(a,b,x-2,x+2,'#f3e3cd');
      band(a,b,x-17,x-9,'#17192840');band(a,b,x+8,x+15,'#17192840');
    }
  }
  const veil=c.createLinearGradient(0,151,0,300);
  veil.addColorStop(0,low+'a1');veil.addColorStop(.35,mid+'2b');veil.addColorStop(1,mid+'00');
  c.fillStyle=veil;c.fillRect(0,151,640,195);
  for (let i=0;i<7;i++) {
    const y=i*65+scroll%65-30,k=highwayScale(y),x=roadCenter(s,k);
    for (const side of [-1,1]) {
      const bx=x+side*354*k,by=132+k*213;
      const post=(i-Math.floor(scroll/65))&1;
      if (post) highwayPalm(c,bx+side*27*k,by,1.48*k,base,side);
      else {
        poly(c,base,bx-4*k,by,bx-3*k,by-172*k,bx-side*55*k,by-191*k,bx-side*62*k,by-181*k,bx+3*k,by-162*k,bx+4*k,by);
        poly(c,sun,bx-side*58*k,by-184*k,bx-side*27*k,by-173*k,bx-side*29*k,by-167*k,bx-side*61*k,by-178*k);
        glow(c,bx-side*46*k,by-178*k,42*k,sun+'ab');
      }
      c.fillStyle=side<0?accent:'#ff8872';c.fillRect(bx-7*k,by-35*k,14*k,20*k);
    }
  }
  if (!s.reduced) for(let i=0;i<22;i++) {
    const k=highwayScale((i*193+scroll*1.3)%380+17);
    const x=roadCenter(s,k)+(i%2?1:-1)*k*(169+i%7*46);
    const y=132+213*k;
    poly(c,'#ffd7b429',x,y,x+1,y,x+(x-320)*.11,y+22*k);
  }
}

// Rear-view body panels, wheels, wing, rear window and running lights.
function coupe(c,x,y,scale,player,lean,active,t) {
  const [lit,body,shade]=player?['#ffdf84','#ff721f','#ac321d']:['#ffc0cd','#e43759','#701f44'];
  c.save();c.translate(x,y);c.scale(scale,scale);c.rotate(lean*.07);
  c.beginPath();c.ellipse(0,1,59,9,0,0,Math.PI*2);c.fillStyle='#080d1cd9';c.fill();
  for(const sign of [-1,1]) {
    const a=sign*37;
    panel(c,a-10,-24,20,27,'#0c0d1c',4);
    if(player) {
      const length=active?70:19+5*Math.sin(t*.41);
      poly(c,active?'#62ffefa3':'#f86b384a',a-6,-6,a+6,-6,a*1.23,length);
      poly(c,active?'#e4fff4':'#ffae56',a-4,-6,a+4,-6,a*1.08,length*.5);
    }
  }
  poly(c,'#100e20',-50,-6,-53,-25,-43,-36,-32,-54,-22,-58,23,-58,32,-54,43,-36,53,-25,50,-6,24,0,-24,0);
  poly(c,lit,-46,-26,-31,-52,-21,-56,22,-56,31,-52,46,-26);
  poly(c,body,-49,-21,-30,-49,30,-49,49,-21);
  poly(c,'#172338',-37,-34,-26,-50,26,-50,37,-34,27,-27,-27,-27);
  poly(c,'#755067',-30,-43,-25,-49,25,-49,32,-40,12,-44);
  poly(c,'#293855',-31,-35,29,-39,34,-34,-26,-31);
  for(const side of [-1,1]) {
    poly(c,body,side*39,-39,side*52,-41,side*54,-36,side*42,-33);
    poly(c,lit,side*32,-30,side*42,-34,side*51,-25,side*26,-24);
  }
  poly(c,shade,-51,-23,-46,-7,-25,-3,24,-3,46,-7,51,-23);
  poly(c,body,-51,-25,-36,-31,36,-31,51,-25,48,-15,34,-9,-34,-9,-48,-15);
  poly(c,'#291d2c',-49,-23,49,-23,43,-12,-43,-12);
  for(const side of [-1,1]) {
    glow(c,side*33,-19,24,'#ff3638bd');
    for(let i=0;i<3;i++) {
      const u=side*(21+i*9);
      poly(c,'#ff392b',u-4,-22,u+4,-22,u+3,-14,u-3,-14);
      c.fillStyle='#fff9c0';c.fillRect(u-2.5,-21,5,4);
    }
    disc(c,side*37,-6,4,'#433445');
    disc(c,side*37,-6,2.4,active?'#7fffe5':'#ffb580');
  }
  panel(c,-12,-17,24,9,player?'#ffe4aa':'#ffb4af',1);
  if(player) {
    label(c,'GP • 01',0,-12,5.5,'#352336');
    for(const i of [-1,1]) poly(c,'#160f20',i*32,-31,i*35,-35,i*36,-28,i*32,-28);
    poly(c,'#141727',-49,-36,49,-36,43,-31,-43,-31);
    c.fillStyle='#ffd29c';c.fillRect(-48,-36,96,1);
    c.fillStyle='#91ffec';c.fillRect(-8,-5,16,2);
  }
  c.restore();
}

export function drawHighway(s,c,tr=v=>v) {
  const sky=s.course?.sky || 'sunset';
  const p=highwaySkies[sky],t=s.reduced?0:s.frame;
  raceSky(s,c,p,t);drawTarmac(s,c,p,t);
  const size=Math.min(1.1,4/s.lanes);
  const entities=[...s.obstacles,...s.cells.filter(o=>!o.taken),{hero:true,lane:s.steer,y:340}];
  for(const item of entities.sort((a,b)=>a.y-b.y)) {
    const [x,y,k]=highwayPoint(s,item.lane,item.y);
    if(item.hero) {
      if (s.charge===3 || s.flash) {
        glow(c,x,y-23,96*k,'#36faff92');
        c.strokeStyle='#8bfff4';c.lineWidth=2.5;
        c.beginPath();c.ellipse(x,y-24,68*k,52*k,0,0,Math.PI*2);c.stroke();
      }
      coupe(c,x,y,k*size,true,s.lean,s.charge===3,t);
    } else if (s.cells.includes(item)) {
      const h=y-(23+Math.sin(t*.1)*4)*k;
      glow(c,x,h,54*k,'#29fffcd2');
      c.save();c.translate(x,h);c.scale(k,k);
      poly(c,'#071e41',0,-30,21,0,0,30,-21,0);
      poly(c,'#46ffe7',0,-26,18,0,0,26,-18,0);
      poly(c,'#f7fff1',0,-22,0,2,-15,0);poly(c,'#088db7',15,0,0,21,0,2);
      c.restore();
    } else {
      if(item.index!=null && item.index===s.protectedRow) continue;
      coupe(c,x,y,k*size*.94,false,0,false,t);
    }
  }
  if(s.flash) {c.fillStyle='#7ef9ff30';c.fillRect(0,0,640,400);}
  const dark='#0c1127e5',aqua='#71ffec';
  panel(c,14,12,122,41,dark,9);
  label(c,tr('得分'),26,32,11,'#b8b7c4','left',30);
  label(c,String(s.score).padStart(4,'0'),122,32,19,'#fff6dc','right',63);
  panel(c,504,12,122,41,dark,9);
  if(s.course) {
    label(c,tr('护盾'),516,32,12,s.charge===3?aqua:'#f2f3ff','left',43);
    for(let i=0;i<3;i++) {
      const x=568+i*17;
      poly(c,s.charge>i?aqua:'#52526b',x-4,24,x+8,24,x+4,40,x-8,40);
    }
    panel(c,213,12,214,35,dark,9);
    label(c,tr('赛段')+'  '+Math.min(3,1+Math.floor(s.passed/6))+' / 3',227,29,12,'#fff6dc','left',84);
    for(let i=0;i<18;i++) {
      const x=311+i*5+Math.floor(i/6)*5;
      panel(c,x,24,3.5,11,i<s.passed?'#ff993c':'#50546d',1);
    }
    const next=s.course.rows[s.passed];
    if (next) {
      panel(c,274,54,92,21,'#13142bcd',8);
      for(let i=0;i<3;i++) label(c,next[i]==='#'?'×':next[i]==='*'?'◆':'·',293+i*27,64,13,
        next[i]==='#'?'#ff7283':next[i]==='*'?aqua:'#fff');
    }
    if(s.combo>1) {
      panel(c,15,59,72,25,dark,7);label(c,'× '+Math.min(5,s.combo),51,71,15,'#ffb660');
    }
    if (s.pulse) label(c,'+'+Math.min(5,s.combo)*10,320,233+s.pulse,20,aqua);
    if (s.frame<92) {
      panel(c,147,358,346,28,dark,8);
      label(c,tr(s.frame?'左右换道 · 收集三枚能量晶体抵挡一次碰撞':'点按两侧或按方向键发车'),320,372,12,aqua,'center',324);
    }
  } else {
    label(c,(s.frame/60).toFixed(1)+' s',565,32,17,aqua);
    if (s.frame<75) {
      panel(c,177,358,286,28,dark,8);label(c,tr('左右键或点按两侧换道 · 避开车流'),320,372,12,'#fff6da','center',266);
    }
  }
  if(s.over) banner(c,s,tr);
}
