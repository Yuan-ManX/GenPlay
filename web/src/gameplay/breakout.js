import { clamp } from './engine.js';
import { boardProblem } from './board.js';
import { drawForge } from './boardArt.js';
import { sparks, tickFx } from './arcade.js';

const KEYS={ArrowLeft:'left',ArrowRight:'right',a:'left',d:'right',A:'left',D:'right',' ':'launch',Enter:'launch'};

// A pulse moves through relays. A brick takes damage at most once per hit.
function impact(s,brick) {
  const queue=[brick],seen=new Set(queue);
  s.lastHit={col:brick.col,row:brick.row};
  for (const br of queue) {
    br.hp--;
    if (br.hp>0) continue;
    s.score+=s.brickScore;
    s.cleared++;
    if (br.tile==='*') s.collected++;
    if (!s.reduced) sparks(s,br.x+br.w/2,br.y+br.h/2,br.tile==='*'?'#ffcf51':'#70eefa',7);
    if (br.tile!=='*' && br.tile!=='+') continue;
    if (!s.reduced) s.waves.push({x:br.x+br.w/2,y:br.y+br.h/2,life:16});
    for (const other of s.bricks) {
      if (seen.has(other) || Math.abs(other.row-br.row)+Math.abs(other.col-br.col)>s.board.radius) continue;
      seen.add(other);queue.push(other);
    }
  }
  if (queue.length>1) {s.combo=queue.length; s.flash=36;}
  s.bricks=s.bricks.filter(b=>b.hp>0);
  if (s.board ? s.collected===s.goal : !s.bricks.length) s.won=s.solved=true;
}

export default {
  random:()=>Math.random(),keys:KEYS,resolution:2,drag:true,
  hint:'左右键移动 · 空格发射 · 也可拖动球拍',
  init({width:W,height:H},config={}) {
    const board=config.board?.kind==='breakout' && !boardProblem(config.board) ? config.board : null;
    const pad=config.paddle || {},ball=config.ball || {},bcfg=board?{}:config.brick || {};
    const cols=bcfg.cols || 10,rows=bcfg.rows || 5,bw=bcfg.w || 56,bh=bcfg.h || 20,gap=bcfg.gap || 4;
    const offX=(W-cols*bw-(cols-1)*gap)/2;
    const bricks=[];
    for(let row=0;row<rows;row++) for(let col=0;col<cols;col++) {
      const tile=board?.rows[row][col] || '#';
      if(tile!=='.') bricks.push({tile,row,col,x:offX+col*(bw+gap),y:40+row*(bh+gap),
        w:bw,h:bh,hp:tile==='X'?2:bcfg.hp || 1});
    }
    const w=pad.w || 90;
    return {W,H,board,bricks,paddle:{x:(W-w)/2,y:H-30,w,h:pad.h||12,speed:pad.speed||6},
      ball:{x:W/2,y:H-45,r:ball.r||6,vx:0,vy:0,speed:ball.speed||4,launched:false},
      goal:bricks.filter(b=>b.tile==='*').length,collected:0,cleared:0,returns:0,
      score:0,over:false,won:false,frame:0,flash:0,fx:[],trail:[],waves:[],
      reduced:!!config.presentation?.reducedMotion,brickScore:config.scoring?.brick ?? 10};
  },
  onPointer(s,x) {s.target=x;s.tap=true;},
  update(s,input) {
    if (s.over || s.won) return;
    s.frame++;
    tickFx(s);
    if(s.flash) s.flash--;
    s.waves=s.waves.filter(f=>--f.life>0);
    const pad=s.paddle,b=s.ball;
    if(input.left || input.right) s.target=null;
    if (input.left) pad.x-=pad.speed;
    if (input.right) pad.x+=pad.speed;
    if (s.target!=null) pad.x+=clamp(s.target-pad.x-pad.w/2,-pad.speed,pad.speed);
    pad.x=clamp(pad.x,0,s.W-pad.w);
    const launch=s.tap || input.launch;
    s.tap=false;
    if (!b.launched) {
      b.x=pad.x+pad.w/2;
      if (launch) {
        b.launched=true;
        b.vx=b.speed*.6*(this.random()<.5?-1:1);
        b.vy=-b.speed;
      }
      return;
    }
    if (!s.reduced) {
      s.trail.push({x:b.x,y:b.y});
      if(s.trail.length>14) s.trail.shift();
    }
    b.x+=b.vx;b.y+=b.vy;
    if(b.x<b.r) {b.x=b.r;b.vx=-b.vx;}
    if(b.x>s.W-b.r) {b.x=s.W-b.r;b.vx=-b.vx;}
    if(b.y<b.r) {b.y=b.r;b.vy=-b.vy;}
    if (b.vy>0 && b.y+b.r>pad.y && b.y-b.r<pad.y+pad.h && b.x>pad.x && b.x<pad.x+pad.w) {
      b.y=pad.y-b.r;
      b.vy=-Math.abs(b.vy);
      b.vx=b.speed*(b.x-pad.x-pad.w/2)/(pad.w/2)*1.1;
      const mag=Math.hypot(b.vx,b.vy);
      b.vx=b.vx/mag*b.speed;b.vy=b.vy/mag*b.speed;
      s.returns++;
      if(!s.reduced) sparks(s,b.x,pad.y,'#a7faff',5);
    }
    if (s.board && !s.saved && b.vy>0 && b.y+b.r>=s.H-6 && Math.floor(b.x/64)===s.board.catchCol) {
      s.saved=true;b.y=s.H-6-b.r;b.vy=-b.vy;
      if (!s.reduced) sparks(s,b.x,b.y,'#ffb647',13);
    }
    if (b.y>s.H) s.over=true;
    for(const br of s.bricks) {
      if(b.x+b.r>br.x && b.x-b.r<br.x+br.w && b.y+b.r>br.y && b.y-b.r<br.y+br.h) {
        const prevX=b.x-b.vx;
        if(prevX<br.x || prevX>br.x+br.w) b.vx=-b.vx;
        else b.vy=-b.vy;
        impact(s,br);
        break;
      }
    }
  },
  render:drawForge,
};
