import { boardProblem, tideStep } from './board.js';
import { drawPond, pondGeometry } from './boardArt.js';
import { sparks, tickFx } from './arcade.js';

const KEYS = {
  ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',
  a:'left',d:'right',w:'up',s:'down',A:'left',D:'right',W:'up',S:'down',
};

export default {
  random:()=>Math.random(),resolution:2,keys:KEYS,
  hint:'方向键或点按转向 · 避开自身与礁石',
  init({width:W,height:H},config={}) {
    const board=config.board?.kind==='snake' && !boardProblem(config.board) ? config.board : null;
    const cell=config.grid?.cellSize || 20;
    const cols=board?24:config.grid?.cols || Math.floor(W/cell);
    const rows=board?16:config.grid?.rows || Math.floor(H/cell);
    const length=board?3:config.snake?.initialLength || 3;
    const body=Array.from({length},(_,i)=>({x:Math.floor(cols/2)-i,y:Math.floor(rows/2)}));
    const flowers=[];
    board?.rows.forEach((row,y)=>[...row].forEach((v,x)=>{if(v==='*') flowers.push({x,y});}));
    const speed=config.snake?.speed || 8;
    return {
      W,H,cell,cols,rows,body,board,flowers,goal:flowers.length,collected:0,
      dir:{x:1,y:0},nextDir:{x:1,y:0},
      food:flowers[0] ?? this._spawnFood(body,cols,rows),
      score:0,over:false,won:false,moveAcc:0,frame:0,moves:0,warps:0,
      speed:board?Math.min(24,Math.max(2,speed)):speed,
      foodValue:config.food?.value || 10,foodGrowth:config.food?.growth || 1,
      pendingGrowth:0,fx:[],reduced:!!config.presentation?.reducedMotion,
    };
  },
  _spawnFood(body,cols,rows) {
    for(let i=0;i<200;i++) {
      const f={x:Math.floor(this.random()*cols),y:Math.floor(this.random()*rows)};
      if (!body.some(p=>p.x===f.x && p.y===f.y)) return f;
    }
    for(let i=0;i<cols*rows;i++) {
      const x=i%cols,y=Math.floor(i/cols);
      if (!body.some(p=>p.x===x && p.y===y)) return {x,y};
    }
    return null;
  },
  onPointer(s,x,y) {
    const g=pondGeometry(s);
    const dx=x-g.x-(s.body[0].x+.5)*g.cell,dy=y-g.y-(s.body[0].y+.5)*g.cell;
    s.tap=Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'up':'down');
  },
  update(s,input) {
    if (s.over || s.won) return;
    if (s.tap) {input={[s.tap]:true}; s.tap=null;}
    if (s.board && !s.frame && !(input.left || input.right || input.up || input.down)) return;
    if (input.left && !s.dir.x) s.nextDir={x:-1,y:0};
    else if (input.right && !s.dir.x) s.nextDir={x:1,y:0};
    else if (input.up && !s.dir.y) s.nextDir={x:0,y:-1};
    else if (input.down && !s.dir.y) s.nextDir={x:0,y:1};
    tickFx(s);
    // Use the simulation clock in the studio, standalone game and replay.
    const prev=s.frame*1000/60;
    s.moveAcc+=(++s.frame*1000/60-prev)/1000;
    const interval=1/s.speed;
    while (s.moveAcc>=interval && !s.over && !s.won) {
      s.moveAcc-=interval;
      this._step(s);
    }
  },
  _step(s) {
    s.dir=s.nextDir;
    const head=s.body[0];
    const x=head.x+s.dir.x,y=head.y+s.dir.y;
    const next=s.board?tideStep(s.board,x,y):{x,y};
    const at=p=>p.x===next.x && p.y===next.y;
    const outside=next.x<0 || next.x>=s.cols || next.y<0 || next.y>=s.rows;
    const rock=s.board?.rows[next.y]?.[next.x]==='#';
    if (outside || rock || s.body.some(at)) {
      s.crash={x,y,type:outside?'edge':rock?'rock':'tail'};
      s.over=true;
      return;
    }
    if (x!==next.x || y!==next.y) s.warps++;
    s.moves++;
    s.body.unshift(next);
    const eaten=s.board?s.flowers.some(at):at(s.food);
    if (eaten) {
      s.score+=s.foodValue;
      s.collected++;
      s.pendingGrowth+=s.foodGrowth;
      if (!s.reduced) {
        const g=pondGeometry(s);
        sparks(s,g.x+(next.x+.5)*g.cell,g.y+(next.y+.5)*g.cell,'#ffd571',15);
      }
      if (s.board) {
        s.flowers=s.flowers.filter(p=>!at(p));
        s.food=s.flowers[0];
      } else s.food=this._spawnFood(s.body,s.cols,s.rows);
      if (!s.food) s.won=s.solved=true;
    }
    if (s.pendingGrowth>0) s.pendingGrowth--;
    else s.body.pop();
  },
  render:drawPond,
};
