import { disc, poly, glow, panel, label, drawFx, banner } from './arcade.js';
const boardColors={
  jade:['#051622','#084548','#2ba49a','#8afbd9','#ffe589'],
  ember:['#190f2b','#662841','#e2603e','#ff9955','#ffe198'],
  dusk:['#0c1429','#193567','#466fce','#88e2ff','#ffd977'],
};

function wash(c,w,h,stops) {
  const g=c.createLinearGradient(0,0,0,h);
  stops.forEach((color,i)=>g.addColorStop(i/(stops.length-1),color));
  c.fillStyle=g;c.fillRect(0,0,w,h);
}
function oval(c,x,y,w,h,color,angle=0) {
  c.beginPath();c.ellipse(x,y,w,h,angle,0,Math.PI*2);c.fillStyle=color;c.fill();
}
function rim(c,x,y,w,h,color,weight=1) {
  c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);
  c.strokeStyle=color;c.lineWidth=weight;c.stroke();
}
function star(c,x,y,r,color) {
  poly(c,color,x,y-r,x+r*.22,y-r*.24,x+r*.78,y,x+r*.22,y+r*.24,x,y+r,x-r*.22,y+r*.24,x-r*.78,y,x-r*.22,y-r*.24);
}

function boardHeader(c,s,tr,title,detail,color) {
  panel(c,0,0,640,34,'#07101eea',0);
  label(c,tr('得分'),17,17,11,'#b1bdce','left',43);
  label(c,String(s.score).padStart(4,'0'),66,17,16,'#fff7da','left',68);
  star(c,220,17,5,color);star(c,420,17,5,color);
  label(c,tr(title),320,17,14,'#fff8e7','center',178);
  label(c,detail,620,17,13,color,'right',168);
}

export function pondGeometry(s) {
  const cell=Math.min(528/s.cols,336/s.rows);
  return {cell,x:(s.W-s.cols*cell)/2,y:211-s.rows*cell/2};
}
function lotus(c,x,y,size,pulse) {
  c.save();c.translate(x,y);c.scale(size,size);
  glow(c,0,0,21+pulse,'#ffb52f60');
  rim(c,0,1,10+pulse,8+pulse,'#ffe7998c');
  for (let i=0;i<7;i++) {
    c.rotate(Math.PI*2/7);
    oval(c,0,-5,3.45,5.75,'#b44822');
    oval(c,0,-5,2.65,5,'#ff993c');
    oval(c,0,-4,1.65,4.5,'#ffeea3');
  }
  disc(c,0,0,4,'#fff6b8');star(c,0,0,5,'#fff');
  c.restore();
}
function rock(c,x,y,r) {
  c.save();c.translate(x,y);c.scale(r,r);
  oval(c,0,5,11,7,'#00091688');
  poly(c,'#102035',-10,4,-7,-6,0,-10,9,-6,10,5,4,10,-5,9);
  poly(c,'#49546b',-10,1,-7,-7,0,-10,8,-7,5,0,-4,6);
  poly(c,'#788491',-7,-7,0,-10,8,-7,1,-5,-6,-1);
  poly(c,'#28354a',-4,6,1,-4,8,-6,10,3,4,7);
  poly(c,'#ffc07d',-7,-7,-1,-10,4,-9,-1,-8,-5,-4);
  c.restore();
}

function pondBorder(c,g,s,p,t) {
  const w=s.cols*g.cell,h=s.rows*g.cell;
  panel(c,g.x-5,g.y-5,w+10,h+10,'#020f1d',6);
  panel(c,g.x-2,g.y-2,w+4,h+4,p[2],4);
  panel(c,g.x,g.y,w,h,p[0],2);
  c.save();c.translate(g.x,g.y);
  c.beginPath();c.rect(0,0,w,h);c.clip();
  glow(c,w*.53,h*.7,w*.69,p[1]);
  glow(c,w*.2,h*.21,w*.5,p[2]+'4a');
  for(let i=0;i<45;i++) {
    const x=((i*151)+t*.08)%w,y=(i*87.39)%h;
    oval(c,x,y,3+i%12,.8,p[3]+'19');
  }
  c.fillStyle=p[3]+'4d';
  for(let y=g.cell;y<h-1;y+=g.cell) for(let x=g.cell;x<w-1;x+=g.cell) c.fillRect(x-.7,y-.7,1.4,1.4);
  c.restore();
  for(const side of [0,1]) {
    c.save();if(side){c.translate(s.W,0);c.scale(-1,1);}
    for(let i=0;i<26;i++){
      const x=(i*33)%Math.max(5,g.x-19),y=43+i*14;
      oval(c,x,y,17+i%7,7+i%4,p[2]+'66',i%3-1);
      oval(c,x+3,y-2,11,3,p[3]+'3a',i%3-1);
      if(i%5===0) lotus(c,x+3,y,.55,0);
    }
    for(const y of [80,208,337]) {
      const x=g.x-29;
      glow(c,x,y,31,'#ffa83575');
      panel(c,x-6,y-11,12,27,'#371e27',3);
      panel(c,x-8,y-9,16,16,'#ff762b',5);
      panel(c,x-5,y-8,10,14,'#ffdc75',5);
      panel(c,x-1.6,y-7,3.2,11,'#ffffdd',1);
      poly(c,'#553533',x-11,y-8,x,y-16,x+11,y-8);
      panel(c,x-10,y-9,20,1.5,'#ffc776');
    }
    if (s.board) {
      const rowY=g.y+(s.board.gateY+.5)*g.cell;
      const colX=g.x+((side?23-s.board.gateX:s.board.gateX)+.5)*g.cell;
      for(const [x,y,angle] of [[g.x,rowY,0],[colX,side?g.y+h:g.y,side?-Math.PI/2:Math.PI/2]]){
        c.save();c.translate(x,y);c.rotate(angle);
        glow(c,0,0,22,'#56edde99');
        panel(c,-3,-10,6,20,'#9ffff3',3);
        for(let k=0;k<2;k++){
          const a=-6-k*5+Math.cos(t/12);
          poly(c,'#9affff',a,-5,a-4,0,a,5,a-2,0);
        }
        c.restore();
      }
    }
    c.restore();
  }
}

export function drawPond(s,c,tr=v=>v) {
  const p=boardColors[s.board?.skin || 'jade'],g=pondGeometry(s);
  const t=s.reduced?0:s.frame;
  wash(c,640,400,[p[1],p[0],p[1]]);
  pondBorder(c,g,s,p,t);
  const cx=i=>g.x+(i+.5)*g.cell,cy=i=>g.y+(i+.5)*g.cell;
  const scale=g.cell/21;
  s.board?.rows.forEach((row,j)=>[...row].forEach((v,i)=>{if(v==='#') rock(c,cx(i),cy(j),scale);}));
  for(const f of s.board?s.flowers:[s.food]) if(f) lotus(c,cx(f.x),cy(f.y),scale,.9*Math.sin(t*.08+f.x));
  const h=s.body[0];
  for(let i=s.body.length-1;i>=0;i--) {
    const b=s.body[i],prev=s.body[i-1],x=cx(b.x),y=cy(b.y),r=scale*(9-3*i/s.body.length);
    if(prev && Math.abs(prev.x-b.x)+Math.abs(prev.y-b.y)===1) {
      c.lineCap='round';c.lineWidth=r*1.52;c.strokeStyle='#65dbb7';
      c.beginPath();c.moveTo(x,y);c.lineTo(cx(prev.x),cy(prev.y));c.stroke();
    }
    disc(c,x,y+2,r+1,'#052531');disc(c,x,y,r,'#83ffe4');disc(c,x,y+1,r*.75,'#179783');
    star(c,x,y,r*.75,i%3?'#b3ffde':'#ffdc84');
  }
  c.save();c.translate(cx(h.x),cy(h.y));c.rotate(Math.atan2(s.dir.y,s.dir.x));c.scale(scale,scale);
  glow(c,0,0,27,'#83ffce61');
  for(const side of [-1,1]) {
    poly(c,'#ffab4e',-3,side*4,-13,side*12,-10,side*6,-17,side*6,-6,0);
    poly(c,'#fff1b0',0,side*6,-10,side*10,-7,side*5);
  }
  oval(c,0,0,11,10,'#e6fff0');oval(c,0,0,9,8,'#61edd0');
  for(const d of [-5,5]) {disc(c,3,d,3.4,'#092237');disc(c,4,d-1,1.3,'white');}
  oval(c,8,0,4,4,'#fff0b8');star(c,-4,0,4,'#fff');
  c.restore();
  drawFx(c,s);
  boardHeader(c,s,tr,s.board?'潮门灵蛇':'贪吃蛇',s.board?tr('莲花')+'   '+s.collected+' / '+s.goal:'× '+s.body.length,p[4]);
  label(c,tr(s.board?'穿过同色潮门 · 收齐莲花':'方向键或点按转向 · 避开自身与礁石'),320,391,11,'#d7fff6','center',485);
  banner(c,{...s,over:s.over||s.won},tr,s.board && !s.frame?tr('按方向键或点按出发'):null);
}
function forgeSky(c,p,t) {
  wash(c,640,400,[p[0],p[1],p[0]]);
  glow(c,320,306,256,p[2]+'95');
  for(let i=1;i<85;i++) {
    const x=(i*347)%640,y=i*i*73.3%399;
    if(i%12===0) star(c,x,y,3,'#fff0c9');
    else disc(c,x,y,.45+i%2*.39,'#ffefca99');
  }
  c.save();c.translate(335,265);c.rotate(-.28);
  rim(c,0,0,172,19,p[3]+'78',6);
  rim(c,0,0,147,16,p[4]+'70',1);
  const sun=c.createLinearGradient(0,-68,0,55);
  sun.addColorStop(0,p[4]);sun.addColorStop(.28,p[3]);sun.addColorStop(.64,p[2]);sun.addColorStop(1,p[1]);
  disc(c,0,0,69,sun);
  c.save();c.beginPath();c.arc(0,0,69,0,Math.PI*2);c.clip();
  for(let i=0;i<17;i++) {
    const y=60-i*7;
    c.fillStyle=p[1]+(i<10?'80':'2f');
    c.fillRect(-75,y,150,Math.max(.5,(16-i)*.32));
  }
  c.restore();
  c.beginPath();c.ellipse(0,0,172,19,0,0,Math.PI);
  c.strokeStyle=p[4]+'aa';c.lineWidth=3;c.stroke();c.restore();
  for(let i=0;i<3;i++) {
    c.fillStyle=[p[1]+'dd',p[0]+'aa',p[0]][i];c.beginPath();c.moveTo(0,400);
    for(let x=0;x<=660;x+=20) c.lineTo(x,305+27*i-55*Math.abs((x-320)/320)+Math.sin(x*1.5+i)*16+Math.sin(x*.04)*8);
    c.lineTo(640,400);c.fill();
  }
  for(let i=-9;i<=9;i++) poly(c,p[3]+'30',320+i*18,339,322+i*18,339,320+i*65,400,318+i*65,400);
  for(let i=0;i<7;i++){
    const a=(i+t/70)%7;
    panel(c,0,338+a*a*1.35,640,1,p[3]+'2e',0);
  }
  for(const x of [0,629]){
    panel(c,x,0,11,400,'#151a30',0);
    for(let i=0;i<16;i++)panel(c,x+3,37+i*23,4,15,i%4?'#39465b':p[3],1);
  }
}
function forgeBrick(c,b,p) {
  const {x,y,w,h,tile}=b,core=tile==='*',relay=tile==='+',armor=b.hp>1;
  const color=core?'#ffd862':relay?'#58f5df':armor?'#b0bbd1':[p[2],p[3],p[2],'#607ca1'][b.row%4];
  panel(c,x,y+2,w,h,'#080e1c',4);
  panel(c,x,y,w,h-1,color,4);
  panel(c,x+1.5,y+2,w-3,h-5,core?'#e35b15':relay?'#08666e':armor?'#455367':'#10183199',3);
  poly(c,'#ffffff3a',x+2,y+2,x+w-3,y+2,x+w-10,y+6,x+7,y+6);
  const u=x+w/2,v=y+h/2;
  if(core) {
    glow(c,u,v,22,'#ffbe338c');
    for(let i of [-1,1])poly(c,'#ffc65b',u+i*10,v,u+i*19,v-4,u+i*16,v,u+i*19,v+4);
    star(c,u,v,10,'#fffbd4');
  } else if(relay) {
    panel(c,u-6,v-1.5,12,3,'#bafff5',1);panel(c,u-1.5,v-6,3,12,'#bafff5',1);
  } else if(armor) {
    for(let i=-2;i<3;i++)poly(c,'#9caac9',u+i*8,v-5,u+i*8+4,v-5,u+i*8,v+4,u+i*8-4,v+4);
  }
}

export function drawForge(s,c,tr=v=>v) {
  const p=boardColors[s.board?.skin || 'ember'],b=s.ball,pad=s.paddle;
  forgeSky(c,p,s.reduced?0:s.frame);
  for(const brick of s.bricks) forgeBrick(c,brick,p);
  for(const wave of s.waves) rim(c,wave.x,wave.y,(17-wave.life)*5,(17-wave.life)*3,'#9afff8',wave.life/6);
  for (const [i,v] of s.trail.entries()) disc(c,v.x,v.y,b.r*(i+1)/15,'#7bf9ff90');
  glow(c,b.x,b.y,b.r*4,'#70fdffb0');
  disc(c,b.x,b.y,b.r+1,'#0cbfed');disc(c,b.x,b.y,b.r,'#fcffff');
  if(s.board && !s.saved) {
    const k=s.board.catchCol*64;
    panel(c,k+1,393,62,6,'#ff8d35',3);panel(c,k+5,393,54,2,'#ffeb9c',1);
    poly(c,'#ffbd50',k+26,391,k+32,386,k+38,391);
  }
  const {x,y,w,h}=pad;
  panel(c,x-1,y-1,w+2,h+2,'#080c19',7);panel(c,x,y,w,h,'#32c3d7',6);
  panel(c,x+4,y,w-8,h*.5,'#cefeff',4);
  for(const k of [x,x+w-13]) {
    panel(c,k,y-1,13,h+2,'#ff6e26',4);panel(c,k+2,y,9,4,'#ffe69b',2);
  }
  panel(c,x+w*.35,y+h-3,w*.3,3,'white',1);
  drawFx(c,s);
  boardHeader(c,s,tr,s.board?'星炉弹球':'打砖块',s.board?tr('晶核')+'   '+s.collected+' / '+s.goal:'× '+s.bricks.length,p[4]);
  if(s.flash) {panel(c,266,186,108,31,'#061128dc');label(c,tr('连锁')+' × '+s.combo,320,201,15,'#fffdb8','center',96);}
  if (!b.launched) {
    panel(c,115,219,410,62,'#0a1225ea',12);
    label(c,tr('空格或点按发射'),320,239,16,'#fff8e7','center',386);
    label(c,tr(s.board?'引爆所有金色晶核 · 青色中继传递冲击':'清除所有砖块'),320,261,13,'#7bfaf1','center',386);
  }
  banner(c,{...s,over:s.over||s.won},tr);
}
