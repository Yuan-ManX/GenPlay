import { useLayoutEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/Language.jsx';
import { boardNames, boardSkins, boardConfig, boardProblem, makeBoard } from '../gameplay/board.js';
import { createLane } from '../gameplay/trials.js';
import '../styles/board.css';

const symbols={'#':'■','*':'✦','+':'+','X':'▧','.':'·'};
const pondTools={'*':'莲花','#':'礁石','.':'擦除'};
const forgeTools={'*':'晶核','#':'砖块','+':'中继','X':'装甲','.':'擦除'};

export function BoardEditor({board,change}) {
  const tr=useI18n();
  const ref=useRef(null);
  const [brush,choose]=useState('*');
  const [zoom,setZoom]=useState(false);
  const [undo,remember]=useState([]);
  const [redo,forward]=useState([]);
  const seed=useRef(4400);
  const pond=board.kind==='snake',tools=pond?pondTools:forgeTools;
  const count=board.rows.join('').split('*').length-1;
  const error=boardProblem(board);
  useLayoutEffect(()=>{
    if(change || error) return;
    const ctx=ref.current.getContext('2d');
    ctx.setTransform(1,0,0,1,0,0);
    createLane(board.kind,{config:boardConfig({},board)},42).draw(ctx,tr);
  },[board,change,error,tr]);

  function update(next) {
    remember([...undo.slice(-39),board]);forward([]);change(next);
  }
  function paint(x,y) {
    const row=[...board.rows[y]];
    row[x]=row[x]===brush ? '.' : brush;
    update({...board,rows:board.rows.map((r,i)=>i===y?row.join(''):r)});
  }
  function slider(key,title,max,min=0) {
    return <label>{tr(title)} <output>{board[key]+(min===0?1:0)}</output>
      <input type="range" min={min} max={max} value={board[key]}
        onChange={e=>update({...board,[key]:+e.target.value})}/></label>;
  }
  if (!change) return <div className="board-preview">
    <canvas width="640" height="400" ref={ref} aria-label={tr(boardNames[board.kind])}/>
    <small>{tr(boardNames[board.kind])} · {tr(tools['*'])} × {count}</small>
  </div>;
  return <section className="sprint-editor board-editor">
    <div className="sprint-tabs">
      {Object.entries(boardSkins).map(([skin,name])=><button type="button" key={skin} data-skin={skin}
        aria-pressed={board.skin===skin} onClick={()=>update({...board,skin})}>{tr(name)}</button>)}
    </div>
    <div className="board-tools">
      {Object.entries(tools).map(([value,title])=><button type="button" key={value} aria-pressed={brush===value}
        onClick={()=>choose(value)}><i data-mark={value}>{symbols[value]}</i> {tr(title)}</button>)}
    </div>
    <div className="board-scroll">
      <div className="board-cells" data-zoom={zoom} data-kind={board.kind} data-skin={board.skin}>
        {board.rows.map((row,y)=>[...row].map((tile,x)=>{
          const start=pond && y===8 && x>=10 && x<=12;
          const gate=pond && ((x===board.gateX && (y===0 || y===15)) || (y===board.gateY && (x===0 || x===23)));
          return <button key={y+'-'+x} type="button" data-mark={start?'start':tile} disabled={start}
            data-gate={gate} aria-label={tr(start?'起点':tools[tile])+' '+(x+1)+', '+(y+1)}
            onClick={()=>paint(x,y)}>{start?(x===12?'▶':'●'):symbols[tile]}</button>;
        }))}
      </div>
    </div>
    <div className="sprint-tabs">
      <button type="button" disabled={!undo.length} onClick={()=>{
        forward([board,...redo]);change(undo.at(-1));remember(undo.slice(0,-1));
      }}>{tr('撤销')}</button>
      <button type="button" disabled={!redo.length} onClick={()=>{
        remember([...undo,board]);change(redo[0]);forward(redo.slice(1));
      }}>{tr('重做')}</button>
      <button type="button" onClick={()=>setZoom(!zoom)}>{zoom?'1×':'2×'}</button>
      <button type="button" onClick={()=>update({...makeBoard(board.kind,seed.current++),skin:board.skin})}>{tr('新布局')}</button>
    </div>
    <small role="status">{tr(tools['*'])} × {count} · {tr(pond?'穿过同色潮门 · 收齐莲花':'引爆所有金色晶核 · 青色中继传递冲击')}</small>
    {pond?<>{slider('gateX','上下潮门',23)}{slider('gateY','左右潮门',15)}</>
      :<>{slider('radius','连锁范围',3,1)}{slider('catchCol','反弹板位置',9)}</>}
    {error && <small role="alert">{tr(error)}</small>}
  </section>;
}
