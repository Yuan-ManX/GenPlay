import { useEffect, useMemo, useRef, useState } from 'react';
import { generateRoom, paintCell, solveRoom, suggestTile } from '../../../shared/phaseRooms.js';
import { phaseTiles, isPhaseSet } from '../gameplay/phaseGrid.js';
import { roomPilot, runRooms } from '../gameplay/roomRun.js';
import { useI18n } from '../i18n/Language.jsx';
import { CameraControls, RoomTimeline, useRoomCapture } from './RoomCinema.jsx';
import { islandView } from '../gameplay/diorama.js';
import { roomShot } from '../gameplay/roomShots.js';
import GamePreview from './GamePreview.jsx';
import { Icon } from './Icons.jsx';
import '../styles/rooms.css';

const hues={A:'#ffab50',B:'#4be2ee'};
const coordinates=cell=>[cell%9*100+50,Math.floor(cell/9)*100+50];
const roomName=(i,tr)=>tr('房间 {n}',{n:i+1});
const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0];

function Tile({tile,phase='A'}) {
  const gate=hues[tile];
  return <svg viewBox="0 0 48 48" aria-hidden="true" className="room-icon">
    {tile==='.' && <circle cx="24" cy="24" r="2" fill="#98b5c1" opacity=".4"/>}
    {tile==='#' && <>
      <rect x="3" y="6" width="42" height="39" rx="6" fill="#1b303a"/>
      <rect x="3" y="3" width="42" height="36" rx="6" fill="#608287"/>
      <rect x="6" y="6" width="36" height="30" rx="4" fill="#38545e"/>
      <path d="M10 11h12l-6 6H9zm27 19H24l8-7h5" fill="#496772"/>
      <path d="m24 12 9 9-9 9-9-9z" stroke="#659595" strokeWidth="2" fill="#304955"/>
    </>}
    {tile==='*' && <g className="room-gem">
      <path d="m24 4 14 19-14 20-14-20Z" fill="#ffde56" stroke="#502c2b" strokeWidth="2"/>
      <path d="m24 6 1 18-13-1Z" fill="#fffbd0"/><path d="m24 41 1-17 11-1Z" fill="#d97b22"/>
    </g>}
    {tile==='@' && <>
      <path fill="#071d29" stroke="#51efda" strokeWidth="3" d="m24 5 13 7 5 14-7 4 4 10-15-4-15 4 4-10-7-4 5-14Z"/>
      <path fill="#51efda" d="M9 23 13 13 24 8l12 6 4 11-7-8H17l-5 7Z"/>
      <path fill="#ff8a34" d="m4 36 13-9 17 1-3 5H15Z"/>
      <circle cx="23" cy="22" r="2.5" fill="#fff6c9"/><circle cx="32" cy="22" r="2.5" fill="#fff6c9"/>
    </>}
    {tile==='>' && <>
      <ellipse cx="24" cy="24" rx="15" ry="20" fill="#152635" stroke="#9feccb" strokeWidth="2"/>
      <ellipse cx="24" cy="24" rx="11" ry="16" fill="#26696d" stroke="#50daba" strokeWidth="2"/>
      <path d="M16 24h15m-6-7 7 7-7 7" stroke="#fffbd7" strokeWidth="3.5" fill="none"/>
    </>}
    {tile==='o' && <>
      <circle cx="24" cy="24" r="20" fill="#0f1928"/>
      <path d="M7 24a17 17 0 0 1 33-5" stroke={hues.A} strokeWidth="3" fill="none"/>
      <path d="M41 24a17 17 0 0 1-33 5" stroke={hues.B} strokeWidth="3" fill="none"/>
      <path d="m24 11 9 11H15z" fill={hues.A}/><path d="M24 37 15 26h18z" fill={hues.B}/>
    </>}
    {gate && <g stroke={gate} fill={gate} strokeWidth="3">
      <rect x="5" y="5" width="38" height="38" rx="6" fillOpacity={phase===tile ? .08 : .28} strokeOpacity=".32"/>
      <path d="M14 6H6v36h8m20 0h8V6h-8" fill="none"/>
      {phase!==tile && <><path d="M14 7v34M24 7v34M34 7v34"/><circle cx="24" cy="24" r="12" strokeWidth="0" fill="#0d1a26"/></>}
      <path d={tile==='A'?'M24 15 33 30H15Z':'m24 14 9 10-9 10-9-10z'} stroke="none"/>
    </g>}
    {'-|!'.includes(tile) && <g transform="translate(24 24)">
      <path d="M-18-16 0-8 18-16 12 8 0 17-12 8Z" fill={tile==='!'?'#ff8d40':'#ec6279'}/>
      <path d="M-12-6 0-1 12-6 7 6 0 11-7 6Z" fill="#331c2c"/>
      <path stroke="#fff9da" strokeWidth="3" strokeLinecap="round" d={tile==='-'?'M-5 3H5':tile==='|'?'M0-2v9':'M0-4v6m0 4v.5'}/>
    </g>}
  </svg>;
}

function Board({rows,path,brush,paint,repair}) {
  const tr=useI18n();
  const stroke=useRef(null);
  function draw(e) {
    const r=e.currentTarget.getBoundingClientRect();
    const x=Math.floor((e.clientX-r.left)*9/r.width), y=Math.floor((e.clientY-r.top)*5/r.height);
    const cell=x+9*y;
    if (x<0 || y<0 || x>=9 || y>=5 || stroke.current?.cell===cell) return;
    const tile=e.buttons===2 ? '.' : brush;
    const next=paintCell(stroke.current?.rows || rows,cell,tile);
    paint(next,!stroke.current);
    stroke.current={cell,rows:next};
  }
  return <div className="room-board" onContextMenu={e=>e.preventDefault()}
    onPointerDown={e=>{
      if (!e.isPrimary || ![0,2].includes(e.button)) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      stroke.current=null; draw(e);
    }} onPointerMove={e=>{
      if (e.currentTarget.hasPointerCapture(e.pointerId) && brush!=='@' && brush!=='>') draw(e);
    }} onLostPointerCapture={()=>{stroke.current=null;}}>
    {Array.from(rows.join(''),(tile,i)=><button type="button" key={i} title={tr(phaseTiles[tile])}
      aria-label={(1+Math.floor(i/9))+','+(i%9+1)+' '+tr(phaseTiles[tile])}
      data-cell={i} data-fix={repair===i || undefined}
      onClick={e=>{if(e.detail===0) paint(paintCell(rows,i,brush),true);}}>
      <Tile tile={tile}/>
    </button>)}
    {path && <svg className="room-path" viewBox="0 0 900 500" aria-hidden="true">
      {path.slice(1).map(({cell},i)=>{
        const [x,y]=coordinates(path[i].cell), [xx,yy]=coordinates(cell);
        return <path key={i} d={'M'+x+' '+y+'L'+xx+' '+yy} stroke={hues[path[i].phase]} strokeWidth="6"
          strokeLinecap="round" strokeDasharray="5 14"/>;
      })}
    </svg>}
  </div>;
}

export function RoomSummary({rooms,view}) {
  const tr=useI18n();
  return <div className="room-summary">{islandView(view) && <b>3D</b>}
    {rooms.map((map,i)=><span key={i} title={roomName(i,tr)}>
      <svg viewBox="0 0 90 50" aria-label={roomName(i,tr)} role="img">
        {Array.from(map.join(''),(t,j)=><rect key={j} x={j%9*10+1} y={Math.floor(j/9)*10+1} width="8" height="8" rx="1"
          fill={hues[t] || ({'#':'#53747b','*':'#ffe260','o':'#fdfcf6','@':'#50f7bc','>':'#70c6ff','.':'#1c303a'})[t] || '#ff7989'}/>)}
      </svg>
    </span>)}
  </div>;
}

export function PatrolEvidence({change}) {
  const tr=useI18n();
  const position=cell=>String.fromCharCode(65+cell%9)+(1+Math.floor(cell/9));
  return <p className="gp-plan-note">{tr('第 {room} 间 · {guard} {from} → {to} · {time}s 阵亡 → 通关，剩余 {hp} HP',
    {...change,guard:tr(phaseTiles[change.guard]),from:position(change.from),
      to:position(change.to),time:(change.loss/60).toFixed(2)})}</p>;
}

export function RoomEvidence({guide}) {
  const tr=useI18n();
  if (!guide) return null;
  return <span className={'room-result '+(guide.won?'ok':'warn')}>
    {tr('路线试演')} {guide.cleared}/{guide.total} · {guide.flips} {tr('换相')} · {(guide.frames/60).toFixed(1)}s
    {!guide.won && ' · '+tr(guide.stuck?'路线受阻':'途中阵亡')}
  </span>;
}

export function RoomReplay({config,guide,view=config.diorama,onView}) {
  const tr=useI18n();
  const canvas=useRef(null);
  const runner=useRef(null);
  const [frame,seek]=useState(0);
  const [speed,rate]=useState(2);
  const [playing,play]=useState(true);
  const [checkpoint,take]=useState(null);
  const limit=guide.frames;
  const camera=useMemo(()=>islandView(view),[view]);
  function paint(at) {
    if (at<runner.current.state.frame) runner.current=roomPilot(config);
    const pilot=runner.current;
    while (pilot.state.frame<at && pilot.step()) { /* seek by replaying inputs */ }
    pilot.state.diorama=camera;
    const ctx=canvas.current.getContext('2d');
    ctx.setTransform(2,0,0,2,0,0);
    ctx.save();
    try { pilot.render(ctx,tr,roomShot(camera,guide,at,pilot.state.reducedMotion,pilot.state.player)); }
    finally { ctx.restore(); }
  }
  const capture=useRoomCapture(canvas,limit,at=>{paint(at);seek(at);});
  const {recording,clip}=capture;
  useEffect(()=>{
    runner.current=roomPilot(config);
    seek(0);
  },[config]);
  useEffect(()=>{
    if (!playing || recording) return;
    let raf,previous,credit=0;
    function tick(now) {
      if (previous) credit+=Math.min(80,now-previous)*.06*speed;
      previous=now;
      const count=Math.floor(credit);
      if (count) { seek(f=>Math.min(limit,f+count)); credit-=count; }
      raf=requestAnimationFrame(tick);
    }
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
  },[playing,speed,limit,recording]);
  useEffect(()=>{
    if (checkpoint || recording) return;
    if (frame>=limit) play(false);
    paint(frame);
  },[config,frame,limit,tr,checkpoint,camera,recording]);
  if (checkpoint) return <div className="room-handoff">
    <GamePreview roomStart={checkpoint} game={{genre:'adventure',config:{...config,diorama:camera},name:tr('双相遗迹')}}/>
    <div className="room-controls">
      <button type="button" onClick={()=>take(null)}>{tr('返回回放')}</button>
      <span>{tr('试演不计入存档')}</span>
    </div>
  </div>;
  return <section className="room-replay">
    <canvas ref={canvas} width="1280" height="800" aria-label={tr('路线试演')}/>
    <RoomTimeline guide={guide} frame={frame} disabled={recording} jump={at=>{play(false);seek(at);}}/>
    <div className="room-controls">
      <button type="button" disabled={recording} aria-label={tr(playing?'暂停':'播放')} onClick={()=>{
        if(frame>=limit) seek(0);
        play(!playing);
      }}>{playing?'Ⅱ':'▶'}</button>
      <input type="range" disabled={recording} aria-label={tr('路线试演')} min="0" max={limit} value={frame}
        onChange={e=>{play(false);seek(Number(e.target.value));}}/>
      <output>{(frame/60).toFixed(1)}s</output>
      <button type="button" disabled={recording} onClick={()=>rate(speed===4 ? 1 : speed*2)}>{recording ? 1 : speed}×</button>
    </div>
    {onView && <CameraControls view={view} onChange={next=>{capture.clear();onView(next);}} disabled={recording}/>}
    <div className="room-controls room-resume">
      <RoomEvidence guide={guide}/>
      <div className="room-actions">
        {capture.supported && (recording
          ? <button type="button" className="record-stop" onClick={capture.cancel}><span aria-hidden="true">●</span> {tr('取消录制')}</button>
          : <button type="button" onClick={()=>{play(false);capture.start();}} disabled={!limit}
              title={tr('从头录制完整路线，视频无声')}><span aria-hidden="true">●</span> {tr('录制视频')}</button>)}
        {clip && <a download={clip.name} href={clip.url}>{tr('下载视频')}</a>}
        <button type="button" disabled={recording || frame>=limit}
          onClick={()=>{play(false);take(runner.current.state);}}>{tr('从这里接管')}</button>
      </div>
    </div>
    {recording && <small role="status">{tr('正在录制无声视频，请保持页面可见。')}</small>}
    {!capture.supported && <small>{tr('当前浏览器不支持视频录制。')}</small>}
    {capture.error && <small role="alert">{tr('录制中断，请保持页面可见并重试。')}</small>}
  </section>;
}

export function RoomEditor({rooms,onChange}) {
  const tr=useI18n();
  const [index,select]=useState(0);
  const i=Math.min(index,rooms.length-1);
  const [brush,pick]=useState('#');
  const [route,show]=useState(true);
  const [past,back]=useState([]);
  const [future,forward]=useState([]);
  const solutions=useMemo(()=>rooms.map(room=>solveRoom(room)),[rooms]);
  const issue=solutions.findIndex(s=>s.error);
  const active=solutions[i];
  const repair=useMemo(()=>active.error && suggestTile(rooms[i]),[rooms,i,active]);
  function commit(next,at=i,record=true) {
    if (record) back(list=>[...list.slice(-39),{rooms,index:i}]);
    forward([]); onChange(next); select(at);
  }
  function replace(rows,record=true) { commit(rooms.map((r,j)=>i===j?rows:r),i,record); }
  function restore(list,set,save) {
    const old=list.at(-1);
    save(stack=>[...stack,{rooms,index:i}]);
    set(list.slice(0,-1)); onChange(old.rooms); select(old.index);
  }
  return <div className="gp-rooms">
    <div className="room-bar">
      {rooms.map((_,j)=><button type="button" key={j} aria-pressed={j===i} data-error={!!solutions[j].error}
        onClick={()=>select(j)} aria-label={roomName(j,tr)}>{'0'+(j+1)}</button>)}
      <button type="button" aria-label={tr('添加房间')} title={tr('添加房间')} disabled={rooms.length===4}
        onClick={()=>commit([...rooms,generateRoom(seed(),rooms.length)],rooms.length)}><Icon name="plus" size={15}/></button>
      <div className="room-fill"/>
      <button type="button" title={tr('重绘本间')} aria-label={tr('重绘本间')} onClick={()=>replace(generateRoom(seed(),i))}><Icon name="dice" size={16}/></button>
      <button type="button" title={tr('移除房间')} aria-label={tr('移除房间')} disabled={rooms.length===1}
        onClick={()=>commit(rooms.filter((_,j)=>i!==j),Math.max(i-1,0))}><Icon name="trash" size={15}/></button>
    </div>
    <div className="room-grid">
      <div className="room-preview">
        <Board rows={rooms[i]} path={route && active.path} brush={brush} repair={repair?.cell}
          paint={replace}/>
        <div className="room-controls">
          <button type="button" aria-pressed={route} onClick={()=>show(!route)}>{tr('路线')}</button>
          <div className="room-fill">{!active.error && <>{active.steps} {tr('步')} · {active.switches} {tr('换相')}</>}</div>
          <button type="button" aria-label={tr('撤销')} disabled={!past.length} onClick={()=>restore(past,back,forward)}>↶</button>
          <button type="button" aria-label={tr('重做')} disabled={!future.length} onClick={()=>restore(future,forward,back)}>↷</button>
        </div>
      </div>
      <div className="room-palette">
        {Object.entries(phaseTiles).map(([t,label])=><button type="button" key={t} aria-label={tr(label)} title={tr(label)}
          aria-pressed={brush===t} onClick={()=>pick(t)}><Tile tile={t}/><span>{tr(label)}</span></button>)}
      </div>
    </div>
    {issue>=0 ? <div className="room-alert" role="alert">
      <span>{roomName(active.error ? i : issue,tr)} · {tr(active.error || solutions[issue].error)}</span>
      {repair && <button type="button" onClick={()=>replace(repair.rows)}>{tr('修复一格')}</button>}
    </div> : <p className="room-legend">{tr('踩换相台切换门 · 集齐水晶进入出口')}</p>}
  </div>;
}

export default function RoomPanel({game,setGame,onTry,ask,study,active}) {
  const tr=useI18n();
  const previous=game.config?.phaseRooms;
  const [rooms,change]=useState(()=>isPhaseSet(previous) ? previous : [generateRoom(42)]);
  const [replay,watch]=useState(null);
  const [view,setView]=useState(game.config?.diorama ?? {sky:'flat'});
  if (game.genre!=='adventure') return <p>{tr('请选择收集探险作品。')}</p>;
  const invalid=rooms.some(r=>solveRoom(r).error);
  function apply(value) {
    setGame(g=>{
      const config={...g.config,phaseRooms:value};
      if (value && islandView(view)) config.diorama=view;
      else delete config.diorama;
      return {...g,config};
    });
    watch(null); onTry();
  }
  return <section className="room-panel">
    <div className="room-heading">
      <h3>{tr('双相遗迹')}</h3>
      {replay?.guide.hp===0 && <button type="button" className="btn-ghost" onClick={()=>study({rooms,view})}>
        <Icon name="compass" size={16}/>{tr('优化守卫路线')}</button>}
      <button type="button" className="btn-ghost" onClick={ask}><Icon name="create" size={16}/>{tr('让 Agent 起草')}</button>
      <button type="button" className="btn-ghost" disabled={invalid} onClick={()=>{
        if (replay) return watch(null);
        const config={...game.config,phaseRooms:rooms};
        watch({config,guide:runRooms(config)});
      }}>{tr(replay?'返回地图':'路线试演')}</button>
      <button type="button" className="btn-primary" disabled={invalid} onClick={()=>apply(rooms)}>
        <Icon name="play" size={15}/>{tr('应用并试玩')}</button>
    </div>
    {replay && active && <RoomReplay {...replay} view={view} onView={setView}/>}
    <div hidden={!!replay}>
      <RoomEditor rooms={rooms} onChange={change}/>
      <CameraControls view={view} onChange={setView}/>
    </div>
    <div className="room-heading room-foot">
      <span>{tr('应用地图后，保存作品即可导出。')}</span>
      {previous && <button type="button" className="btn-ghost" onClick={()=>apply(null)}>{tr('恢复经典关卡')}</button>}
    </div>
  </section>;
}
