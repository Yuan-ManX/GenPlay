// Render in world units. Decorative effects never advance the simulation RNG.
export function disc(c,x,y,r,color) {
  c.fillStyle=color;
  c.beginPath();
  c.arc(x,y,r,0,Math.PI*2);
  c.fill();
}

export function poly(c,color,...points) {
  c.fillStyle=color;
  c.beginPath();
  c.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
  c.closePath();
  c.fill();
}

export function glow(c,x,y,r,color) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);
  g.addColorStop(1,color.slice(0,7)+'00');
  disc(c,x,y,r,g);
}

export function panel(c,x,y,w,h,color='#091529df',r=8) {
  c.fillStyle=color;
  c.beginPath();
  c.roundRect(x,y,w,h,r);
  c.fill();
}

export function label(c,text,x,y,size=13,color='#fff',align='center',limit=620) {
  c.fillStyle=color;
  c.font='800 '+size+'px system-ui,sans-serif';
  c.textAlign=align;
  c.textBaseline='middle';
  c.fillText(text,x,y,limit);
}

export function jewel(c,x,y,r,color) {
  glow(c,x,y,r*2,color+'80');
  poly(c,'#402345',x,y-r-2,x+r*.8+2,y,x,y+r+2,x-r*.8-2,y);
  poly(c,color,x,y-r,x+r*.8,y,x,y+r,x-r*.8,y);
  poly(c,'#fffad4',x,y-r,x,y+2,x-r*.8,y);
  poly(c,'#47174265',x+r*.8,y,x,y+r,x,y+2);
}

// Art and collision use the same position. Particles only store their origin,
// direction and remaining life, so save points need no canvas resources.
export function sparks(s,x,y,color,n=9) {
  for(let i=0;i<n;i++) {
    const a=i*2.4+s.frame, speed=1.2+i%4;
    s.fx.push({x,y,color,dx:Math.cos(a)*speed,dy:Math.sin(a)*speed,life:15+i%9});
  }
}

export function tickFx(s) {
  for(const f of s.fx) {
    f.life--;
    f.x+=f.dx; f.y+=f.dy;
    f.dx*=.91; f.dy*=.91;
  }
  s.fx=s.fx.filter(f=>f.life>0);
  if(s.hurt>0) s.hurt--;
  if(s.flicker>0) s.flicker--;
}

export function drawFx(c,s) {
  for(const f of s.fx) {
    const size=f.life/5;
    c.fillStyle=f.life>14?'#ffffea':f.color;
    c.fillRect(f.x-size/2,f.y-size/2,size,size);
  }
  if(s.flicker>0) {
    c.fillStyle='#ff43302b';
    c.fillRect(s.camX||0,0,s.W,s.H);
  }
}

// Short call-and-response patterns driven by game time. A composed track
// takes precedence, and the music stops while the player picks a refit.
const themes = {
  flight: ['A3 E4 A4 E4 C4 G4 E4 G4 F3 C4 A4 C4 G3 D4 B4 D4',
    'E5 - - A4 - - G4 - E5 - D5 - - C5 - -'],
  cloud: ['C4 - G4 - E4 - A4 - F4 - C4 - G4 - D4 -',
    '- E5 G5 - - E5 D5 - C5 - A4 C5 - - D5 -'],
  temple: ['D3 - A3 - - D4 - - C3 - G3 - - A3 - -',
    '- - F4 - A4 - - - E4 - - D4 - - C4 -'],
};
for (const name of Object.keys(themes)) themes[name]=themes[name].map(line=>line.split(' '));

export function arcadeAudio(s,audio,track) {
  if(s.sound) audio.playSfx(s.sound);
  s.sound=null;
  if(s.note) audio.playNote(s.note,'reed',true);
  s.note=null;
  if (track || !s.frame || s.over || s.phase==='refit' || audio.isMuted?.()) return;
  const beat=s.phase==='boss'?11:s.theme==='flight'?14:s.theme==='cloud'?17:22;
  if (s.frame%beat) return;
  const step=Math.floor(s.frame/beat);
  const [bass,melody]=themes[s.theme];
  const low=bass[step%16], high=melody[(step+(s.level-1)*4)%16];
  if (low!=='-') audio.playNote(low,'bass',true);
  if (high!=='-' && step%64<48) audio.playNote(high,'reed',true);
}

export function meters(c,s,title,detail,ratio,color='#ffbc57') {
  panel(c,12,11,148,32);
  const max=Math.min(8,s.maxHp);
  for(let i=0;i<max;i++) {
    const x=24+i*127/max;
    poly(c,i<Math.ceil(s.player.hp*max/s.maxHp)?'#ff6874':'#4e4257',
      x,34,x+4,20,x+124/max,20,x+124/max-4,34);
  }
  panel(c,172,11,296,32);
  label(c,title,320,27,14,'#f0f9ff','center',276);
  panel(c,480,11,148,32);
  label(c,detail,554,24,12,color,'center',136);
  panel(c,491,34,126,3,'#536575',1);
  if(ratio>0) panel(c,491,34,126*Math.min(1,ratio),3,color,1);
}

export function banner(c,s,tr,message) {
  if(s.over) {
    panel(c,155,138,330,125,'#071328ee',15);
    label(c,tr(s.solved?'挑战完成':'游戏结束'),320,175,24,s.solved?'#9effdf':'#ff9683');
    label(c,tr('得分')+'   '+s.score+'    ·    '+tr('重新开始')+'  ↵',320,226,16);
  } else if(message) {
    panel(c,110,348,420,38);
    label(c,message,320,367,15,'#ffecb3','center',400);
  }
}

const skies=[
  ['#358bb9','#89dfec','#fff2c4','#78bcca','#49869a','#286077'],
  ['#523779','#ed7379','#ffcf77','#ab6283','#623e73','#402c56'],
  ['#091343','#37569a','#91cfce','#425d89','#243e6c','#182948'],
];

// Layered ridgelines, sunlit clouds and the nearer tree line scroll at
// different rates as the player moves between islands.
export function highlands(c,cam,frame,index) {
  const [top,mid,bottom,far,rock,near]=skies[index];
  const g=c.createLinearGradient(0,0,0,370);
  g.addColorStop(0,top); g.addColorStop(.55,mid); g.addColorStop(1,bottom);
  c.fillStyle=g; c.fillRect(0,0,640,400);
  const sx=475-cam*.017;
  glow(c,sx,125,164,bottom+'99');
  disc(c,sx,125,49,index===2?'#d4ffff':'#fff8d0');
  for(let i=0;i<86;i++) disc(c,(i*211)%640,(i*i*17)%225,i%3*.5+.3,'#ffffff90');
  for(let i=0;i<9;i++) {
    const x=800-((i*283+cam*.08+frame*.12)%1020), y=75+i*59%170;
    c.fillStyle='#fffcde46';
    c.beginPath();
    c.moveTo(x-70,y);
    c.bezierCurveTo(x-45,y-8,x-56,y-23,x-29,y-19);
    c.bezierCurveTo(x-13,y-70,x+42,y-43,x+45,y-19);
    c.bezierCurveTo(x+81,y-25,x+78,y-4,x+115,y);
    c.fill();
    c.fillRect(x-102,y+5,122,3);
  }
  // A flock crosses the sun above the two ridges.
  for(let i=0;i<5;i++) {
    const x=710-(frame*.36+cam*.06+255)%860+i*13;
    const y=95+Math.abs(2-i)*5+Math.sin(frame*.021+i)*3;
    const up=3*Math.sin(frame*.14+i);
    poly(c,near+'b3',x-6,y-up,x-2,y-1,x,y,x+3,y-2,x+6,y-up,x,y+2);
  }
  for(let j=0;j<2;j++) {
    for(let i=-1;i<7;i++) {
      const x=i*155-cam*(.1+j*.13)%155, k=i+Math.floor(cam*(.1+j*.13)/155);
      const y=158+j*68+Math.sin(k*9.3+j*3)*44;
      poly(c,j?rock:far,x-176,400,x,y,x+172,400);
      poly(c,'#14295033',x,y,x+172,400,x+16,400,x+38,y+91,x+3,y+60);
      poly(c,'#fffbe880',x,y,x+39,y+(400-y)*.23,x+4,y+24,x-5,y+39,x-14,y+26,x-44,y+(400-y)*.25);
    }
  }
  // A procession of lit mountain shrines marks the path to the final gate.
  for(let i=0;i<3;i++) {
    const x=154+i*430-(cam*.31)%430;
    const y=238+24*Math.sin((i+Math.floor(cam*.31/430))*3.7);
    c.save(); c.translate(x,y); c.globalAlpha=.74;
    poly(c,near,-113,146,-65,23,-24,6,21,6,48,21,112,150);
    for(let j=-4;j<=4;j++) {
      const offset=j*12,base=7+j*j*1.3;
      c.fillStyle=near; c.fillRect(offset-5,base,11,99);
      c.fillStyle=bottom+'40'; c.fillRect(offset-5,base+5,3,35+Math.cos(j)*16);
      if(Math.abs(j)>1) {
        const tip=base-18-Math.sin(j*9)*8;
        poly(c,near,offset-8,base+4,offset,tip,offset+8,base+4);
      }
    }
    c.fillStyle=near; c.fillRect(-1,-64,2,68);
    for(let j=0;j<3;j++) {
      const w=21-j*4,b=9-j*16;
      c.fillStyle=near; c.fillRect(-w*.55,b-14,w*1.1,14);
      poly(c,near,-w,b-18,-w*.7,b-16,0,b-25,w*.7,b-16,w,b-18,w*.78,b-11,-w*.78,b-11);
      c.fillStyle=index===2?'#fff6ba':'#ffca77';
      for(let n=-1;n<=1;n++) c.fillRect(n*5-1,b-8,2,5);
    }
    c.restore();
  }
  const mist=c.createLinearGradient(0,215,0,395);
  mist.addColorStop(0,bottom+'00'); mist.addColorStop(1,bottom+'eb');
  c.fillStyle=mist; c.fillRect(0,215,640,185);
  for(let i=0;i<36;i++) {
    const x=i*20-cam*.36%20,k=i+Math.floor(cam*.36/20);
    const y=365+Math.cos(k*.36)*24+Math.sin(k*7.42)*13;
    disc(c,x,y,44,bottom+'55');
  }
  for(let i=0;i<41;i++) {
    const x=i*18-cam*.42%18, k=i+Math.floor(cam*.42/18);
    const y=334+26*Math.sin(k*.3)+19*Math.cos(k*12);
    poly(c,near,x, y,x+16,y+36,x+9,y+34,x+21,y+57,x+15,y+54,x+28,410,x-28,410,x-16,y+54,x-22,y+57,x-9,y+34,x-16,y+36);
  }
}
