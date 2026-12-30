import { selectLayouts } from './layoutSelection.js';
import { boardConfig, boardProblem, makeBoard } from '../../web/src/gameplay/board.js';
import { proveBoard } from '../../web/src/gameplay/boardPilot.js';
import { createLane } from '../../web/src/gameplay/trials.js';
import { actionsFor, decodeInput } from '../../web/src/gameplay/evolution.js';

function measure(genre,config,round,trace) {
  const lane=createLane(genre,{config},round.seed);
  const s=lane.state;
  for (const input of round.inputs) {
    const moves=s.moves,hit=s.lastHit;
    lane.step(input);
    if(trace && s.moves!==moves) trace.push(s.body[0]);
    if(trace && s.lastHit!==hit) trace.push({x:s.lastHit.col,y:s.lastHit.row});
    if(s.over || s.won) break;
  }
  const {status,frame,score}=lane.report();
  return {status,frame,score,collected:s.collected,...(genre==='snake'
    ? {warps:s.warps,...(s.crash && {crash:s.crash})} : {returns:s.returns,cleared:s.cleared,saved:!!s.saved,
      ...(s.over && {miss:Math.min(9,Math.max(0,Math.floor(s.ball.x/64)))})})};
}

function adapt(base,rounds,i) {
  const board=structuredClone(base),pond=board.kind==='snake';
  const rows=board.rows.map(r=>[...r]);
  // Start with just the missed rebound or blocked exit. Additional candidates
  // relocate existing targets rather than increasing the reward per action.
  for(let j=0;j<rounds.length;j++) {
    const {before,trace}=rounds[(i+j)%rounds.length];
    const hit=before.crash;
    if (pond) {
      if(hit?.type==='edge') {
        if(hit.x<0 || hit.x>23) board.gateY=hit.y;
        else board.gateX=hit.x;
      } else if(hit?.type==='rock') rows[hit.y][hit.x]='.';
      if(!i) continue;
      for (const {x,y} of trace) if(rows[y][x]==='#') rows[y][x]='.';
    } else if (before.miss!=null) board.catchCol=before.miss;
    if(!trace.length || !i) continue;
    const point=trace[pond?Math.min(trace.length-1,2+i%Math.max(1,trace.length-2)):i%trace.length];
    const {x,y}=point;
    if(pond && (trace.length<3 || (y===8 && x>=10 && x<=12))) continue;
    if(rows[y][x]==='*') continue;
    const targets=[];
    rows.forEach((r,v)=>r.forEach((tile,u)=>{if(tile==='*') targets.push([u,v]);}));
    const [a,b]=targets[(i+j)%targets.length];
    rows[b][a]=pond?'.':rows[y][x];
    rows[y][x]='*';
  }
  if(pond) {
    for (const [x,y] of [[0,board.gateY],[23,board.gateY],[board.gateX,0],[board.gateX,15]]) {
      if(rows[y][x]==='#') rows[y][x]='.';
    }
  }
  board.rows=rows.map(r=>r.join(''));
  return board;
}

function changes(board,previous) {
  const tiles=[];
  board.rows.forEach((row,y)=>[...row].forEach((v,x)=>{
    if(v!==previous.rows[y][x]) tiles.push([x,y]);
  }));
  return tiles;
}

export function studyBoard({genre,config,recordings},progress) {
  const pond=genre==='snake';
  if (!pond && genre!=='breakout') return null;
  // A different board size has no matching cells for these controls.
  if (pond ? (config.grid?.cols??32)!==24 || (config.grid?.rows??20)!==16 || (config.snake?.initialLength??3)!==3 :
    (config.brick?.cols??10)!==10 || (config.brick?.rows??5)!==5) return null;
  const keys=actionsFor(genre);
  const rounds=recordings.map(({seed,tape})=>{
    const round={seed,inputs:tape.map(mask=>decodeInput(keys,mask)),trace:[]};
    round.before=measure(genre,config,round,round.trace);
    return round;
  });
  if(!rounds.some(r=>r.trace.length || r.before.crash?.type==='rock')) return null;
  const authored=config.board?.kind===genre && !boardProblem(config.board);
  const original=authored?config.board:makeBoard(genre,rounds[0].seed);
  const candidates=new Map();
  for(let i=0;i<24;i++) {
    const base=authored || !i ? original:makeBoard(genre,rounds[0].seed+i*7919);
    const board=adapt(base,rounds,i);
    if(!boardProblem(board)) candidates.set(JSON.stringify(board),board);
  }
  let completed=0;
  const count=candidates.size,options=[];
  for(const board of candidates.values()) {
    const variant=boardConfig(config,board);
    const trials=rounds.map(round=>({before:round.before,after:measure(genre,variant,round)}));
    progress?.({stage:'variants',completed:++completed,total:count});
    if(trials.some(({before:a,after:b})=>
      (a.status==='通关' && b.status!=='通关') ||
      (b.status==='结束' && (a.status!=='结束'||b.frame<a.frame)) ||
      b.score<a.score || b.collected<a.collected || (!pond && b.returns<a.returns))) continue;
    const rescued=trials.filter(({before:a,after:b})=>a.status==='结束' && b.status!=='结束').length;
    const gained=trials.reduce((n,{before:a,after:b})=>n+b.collected-a.collected,0);
    if (!rescued && !gained) continue;
    // A single lucky launch should not replace the rest of the challenge.
    if (!pond && trials.some(({before,after})=>!after.returns &&
      (after.status==='通关' || (!authored && after.collected>2) ||
        (before.miss!=null && after.status!=='结束' && !after.saved)))) continue;
    const tiles=authored?changes(board,original):[];
    options.push({board,trials,rescued,gained,tiles,count,authored});
  }
  options.sort((a,b)=>b.rescued-a.rescued || (authored && b.rescued ? a.tiles.length-b.tiles.length:0)
    || b.gained-a.gained || a.tiles.length-b.tiles.length);
  return selectLayouts(options,({board})=>{
    const proof=proveBoard(genre,boardConfig(config,board));
    if(!proof || (!pond && proof.runs.some(r=>r.frames<150))) return null;
    // Route inputs are regenerated during rehearsal, never included in memory.
    return {runs:proof.runs};
  });
}
