// Board coordinates are shared by the editor, worker, playable and exported game.
export const boardNames={snake:'潮门灵蛇',breakout:'星炉弹球'};
export const boardSkins={jade:'翡翠',ember:'琥珀',dusk:'暮蓝'};
export function boardProblem(board) {
  const {kind,rows,skin,gateX,gateY,radius}=board || {};
  const pond=kind==='snake';
  if (!pond && kind!=='breakout' || typeof skin!=='string' || !Object.hasOwn(boardSkins,skin) || !Array.isArray(rows) ||
    rows.length!==(pond ? 16 : 5) || Array.from(rows).some(r=>typeof r!=='string' ||
      r.length!==(pond?24:10) || !(pond?/^[.*#]+$/:/^[.*#+X]+$/).test(r))) return '请检查布局尺寸和格子类型。';
  const count=rows.join('').split('*').length-1;
  if (pond) {
    if (![gateX,gateY].every(Number.isInteger) || gateX<0 || gateX>23 || gateY<0 || gateY>15) return '请将潮门放在边界上。';
    if (rows[8].slice(10,13)!=='...') return '请留出灵蛇的起点。';
    if ([rows[0][gateX],rows[15][gateX],rows[gateY][0],rows[gateY][23]].includes('#')) return '礁石挡住了潮门。';
    if (count<4 || count>12) return '请放置 4 到 12 朵莲花。';
  } else {
    if (!Number.isInteger(board.catchCol) || board.catchCol<0 || board.catchCol>9) return '请检查反弹板位置。';
    if (!Number.isInteger(radius) || radius<1 || radius>3) return '连锁范围为 1 到 3 格。';
    if (count<3 || count>8) return '请放置 3 到 8 枚晶核。';
  }
  return null;
}

export function makeBoard(kind,seed=4399) {
  let n=seed>>>0;
  const rand=max=>Math.floor(((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)*max);
  const rows=[];
  if (kind==='snake') {
    for(let y=0;y<16;y++) rows.push(Array(24).fill('.'));
    for(let i=0;i<8;i++) {
      const x=1+(i%4)*6+rand(4),y=i<4 ? 1+rand(5) : 10+rand(5);
      rows[y][x]='*';
      const r=y+(i<4 ? 1 : -1);
      rows[r][x]=rows[r][x+(i%2 ? -1 : 1)]='#';
    }
    return {kind,skin:'jade',gateX:3+rand(18),gateY:8,rows:rows.map(r=>r.join(''))};
  }
  for(let y=0;y<5;y++){
    const row=Array.from({length:10},(_,x)=> {
      const v=rand(10);
      return v<2?'.':v===2?'+':v===4?'X':'#';
    });
    row[(y*3+rand(3))%10]='*';
    rows.push(row.join(''));
  }
  return {kind,skin:'ember',radius:2,catchCol:rand(10),rows};
}

export function boardConfig(config,board) {
  const pond=board.kind==='snake';
  return {...config,board,...(pond
    ? {grid:{...config.grid,cols:24,rows:16},snake:{...config.snake,initialLength:3}}
    : {brick:{...config.brick,cols:10,rows:5,w:56,h:20,gap:4,hp:1}}),
    winCondition:{type:pond?'lotus':'cores',count:board.rows.join('').split('*').length-1}};
}

export function tideStep(board,x,y) {
  if (y===board.gateY) x=(x+24)%24;
  if (x===board.gateX) y=(y+16)%16;
  return {x,y};
}
