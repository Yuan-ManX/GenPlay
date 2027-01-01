import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/Language.jsx';
import { layoutChoices, paceLabels } from '../../../shared/layoutPace.js';
import { sprintSkies, sprintConfig } from '../gameplay/sprint.js';
import { boardConfig } from '../gameplay/board.js';
import { landingPilot } from '../gameplay/landingPilot.js';
import { boardPilot } from '../gameplay/boardPilot.js';
import { sprintPilot } from '../gameplay/sprintPilot.js';
import { createTimeline } from '../gameplay/trials.js';
import { actionsFor, decodeInput } from '../gameplay/evolution.js';
import { useRoomCapture } from './RoomCinema.jsx';
import GamePreview from './GamePreview.jsx';
import '../styles/sprint.css';

const seconds=frame=>(frame/60).toFixed(2)+'s';
const tileNames={'*':'水晶','#':'对手车','.':'空车道'};

export function TrackMap({track,change,active=-1,seek}) {
  const tr=useI18n();
  const [section,select]=useState(0);
  const [brush,choose]=useState('*');
  function paint(row,index,lane) {
    const cells=[...row];
    if (brush==='*') {
      const previous=row.indexOf('*');
      cells[previous]=cells[lane]; cells[lane]='*';
    } else {
      if (row[lane]==='*') return;
      if (row[lane]==='#' && row.includes('.')) cells[row.indexOf('.')]='#';
      cells[lane]=row[lane]==='#' ? '.' : '#';
    }
    change({...track,rows:track.rows.map((r,i)=>i===index ? cells.join('') : r)});
  }
  const map=<div className="sprint-strip" aria-label={tr('飞驰赛道')}>
    {track.rows.map((row,i)=>{
      const pixels=[...row].map((tile,j)=><i key={j} data-tile={tile}/>);
      return seek ? <button type="button" key={i} aria-current={active===i} onClick={()=>seek(i)}
        aria-label={tr('第 {n} 排',{n:i+1})}>{pixels}</button>
        : <span key={i} data-selected={change && Math.floor(i/6)===section}>{pixels}</span>;
    })}
  </div>;
  if (!change) return map;
  return <section className="sprint-editor">
    <div className="sprint-palette">
      {Object.entries(sprintSkies).map(([sky,title])=><button type="button" key={sky}
        data-sky={sky} aria-pressed={track.sky===sky} onClick={()=>change({...track,sky})}>{tr(title)}</button>)}
    </div>
    {map}
    <div className="sprint-tabs">
      {[0,1,2].map(i=><button type="button" key={i} aria-pressed={section===i}
        onClick={()=>select(i)}>{tr('赛段')} 0{i+1}</button>)}
    </div>
    <div className="sprint-tiles">
      {track.rows.slice(section*6,section*6+6).map((row,n)=>{
        const index=section*6+n;
        return <div key={index}><small>{String(index+1).padStart(2,'0')}</small>
          {[...row].map((tile,lane)=><button key={lane} type="button" disabled={brush==='#' && tile==='*'}
            data-tile={tile} onClick={()=>paint(row,index,lane)}
            aria-label={tr('第 {n} 排',{n:index+1})+' · '+(lane+1)+' · '+tr(tileNames[tile])}>
            {tile==='*'?'◆':tile==='#'?'▰':'·'}
          </button>)}
        </div>;
      })}
    </div>
    <div className="sprint-tabs">
      <button type="button" aria-pressed={brush==='*'} onClick={()=>choose('*')}><span aria-hidden="true">◆</span> {tr('移动晶体')}</button>
      <button type="button" aria-pressed={brush==='#'} onClick={()=>choose('#')}><span aria-hidden="true">▰</span> {tr('切换车流')}</button>
    </div>
    <label>{tr('基准间隔')} <output>{track.beat} {tr('帧')}</output>
      <input type="range" min="32" max="64" value={track.beat} onChange={e=>change({...track,beat:+e.target.value})}/>
    </label>
  </section>;
}

function LayoutMap({option}) {
  const {board,track}=option;
  const pond=board?.kind==='snake';
  const cols=track?18:pond?24:10;
  const height=track?3:pond?16:5;
  const tiles=(board || track).rows;
  const colors={'#':track?'#f37872':'#69899e','*':track?'#80eed9':'#ffcb65','+':'#53d5c3',X:'#cad5dd'};
  return <svg className="pace-map" viewBox={`-1 -1 ${cols+2} ${height+2}`} aria-hidden="true">
    {tiles.map((row,y)=>[...row].map((v,x)=>v==='.' && !track ? null :
      <rect key={y+'-'+x} x={track?y:x} y={track?x:y} width=".88" height=".88" rx=".13" fill={colors[v] || '#344252'}/>))}
    {pond && [[board.gateX,-.8],[board.gateX,16],[-.8,board.gateY],[24,board.gateY]].map(([x,y])=>
      <rect key={x+'-'+y} x={x} y={y} width="1" height=".8" fill="#5efce8"/>)}
    {board?.kind==='breakout' && <rect x={board.catchCol} y="5.3" width="1" height=".4" fill="#ff963a"/>}
  </svg>;
}

function PacePicker({choices,selected,select}) {
  const tr=useI18n();
  return <div className="pace-picker" role="group" aria-label={tr('选择关卡节奏')}>
    <div>{tr('自动通关平均用时')} · {tr('切换方案时保留当前帧')}</div>
    <div className="pace-options">
      {choices.map(option=><button key={option.pace} type="button" aria-pressed={option===selected}
        onClick={()=>select(option.pace)}>
        <LayoutMap option={option}/>
        <span>{tr(paceLabels[option.pace])}<b>{seconds(option.meanFrames)}</b></span>
      </button>)}
    </div>
  </div>;
}

export function LayoutEvidence({study,board=false,showPace=true}) {
  const tr=useI18n();
  return <div className="gp-opening sprint-evidence">
    <strong>{tr(board?'已试跑 {n} 个布局':'已试跑 {n} 条赛道',{n:study.count})}</strong>
    {showPace && study.meanFrames>0 && <div><span>{tr(paceLabels[study.pace])}</span>
      <b>{tr('自动通关平均用时')} · {seconds(study.meanFrames)}</b></div>}
    {study.authored && study.tiles.length>0 && <small>{tr('调整了 {n} 个格子',{n:study.tiles.length})}</small>}
    {study.changedRows && <small>{tr('调整第 {rows} 排，保留原节奏。',{rows:study.changedRows.join(', ')})}</small>}
    {study.trials.map(({before,after},i)=><div key={i}>
      <span>{tr('第 {n} 局',{n:i+1})} · {seconds(before.frame)}</span>
      <b>{tr(before.status)} → {tr(after.status)} · {board ? tr('得分')+' '+before.score+' → '+after.score : '◆ '+after.collected}</b>
      {after.saved && <small>{tr('反弹板救回落球')}</small>}
      {after.warps>0 && <small>{tr('穿过潮门 {n} 次',{n:after.warps})}</small>}
    </div>)}
    <small>{tr('仅比较录制时段，完整赛程另行试跑。')}</small>
  </div>;
}

export function Replay({game,recording,proof,lag=0,run,mark,overlay,onStage}) {
  const tr=useI18n();
  const canvas=useRef(null);
  const original=useRef(null);
  const {config,genre}=game;
  const board=genre!=='racing';
  const [frame,setFrame]=useState(mark?.rescued ? Math.min(recording.tape.length,mark.frame+8,mark.fall>mark.frame?mark.fall-1:mark.frame) : 0);
  const [playing,play]=useState(!mark && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [checkpoint,take]=useState(null);
  const [side,showSide]=useState('candidate');
  const drive=useRef(null);
  const pair=useMemo(()=>{
    if (!recording) return null;
    const timeline=createTimeline(game,recording.seed,[{config:recording.before},{config}],recording.practice);
    const keys=actionsFor(genre);
    for (const mask of recording.tape) timeline.record(decodeInput(keys,mask));
    return {timeline,firstChange:timeline.divergence};
  },[recording,game,config,genre]);
  const {first,interval,finish}=useMemo(()=>board ? {finish:run?.frames} : sprintPilot(config,lag).state.timing,[config,lag,board,run]);
  const limit=pair ? pair.timeline.length : finish;
  const stage=run?.stages?.findIndex(at=>frame<at);
  useEffect(()=>{
    if(onStage && run?.stages) onStage(stage===-1 ? run.stages.length : stage+1);
  },[stage,run,onStage]);
  const jump=at=>{play(false);setFrame(Math.min(limit,Math.max(0,at)));};
  const previousPair=useRef(pair);
  useLayoutEffect(()=>{
    if (pair && previousPair.current!==pair) {
      play(false);
      setFrame(f=>Math.min(f,limit));
      showSide('candidate');
      take(null);
    }
    previousPair.current=pair;
  },[pair,limit]);
  function context(ref) {
    const ctx=ref.current.getContext('2d');
    ctx.setTransform(2,0,0,2,0,0);
    return ctx;
  }
  function draw(at) {
    if (pair) {
      pair.timeline.seek(at);
      pair.timeline.draw([context(original),context(canvas)],tr,overlay);
    } else {
      if (!drive.current || at<drive.current.state.frame) drive.current=genre==='platformer'
        ? landingPilot(config,run) : board ? boardPilot(genre,config,run) : sprintPilot(config,lag);
      while (drive.current.state.frame<at && drive.current.advance()) { /* replay the input prefix */ }
      drive.current.draw(context(canvas),tr);
    }
  }
  const capture=useRoomCapture(canvas,limit,at=>{draw(at);setFrame(at);});
  const {recording:busy,clip}=capture;
  useLayoutEffect(()=>{
    if (!checkpoint && !busy) draw(frame);
  },[frame,checkpoint,busy,tr,pair,overlay]);
  useLayoutEffect(()=>{
    if (!playing || busy || checkpoint) return;
    const start=performance.now(),origin=frame;
    let raf;
    function tick(now) {
      const next=Math.min(limit,origin+Math.floor((now-start)*.06));
      setFrame(next);
      if (next<limit) raf=requestAnimationFrame(tick);
      else play(false);
    }
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
  },[playing,busy,checkpoint,limit]);
  if (checkpoint) return <>
    <GamePreview game={{genre,name:game.name,config}} roomStart={checkpoint}/>
    <button className="btn-ghost" onClick={()=>take(null)}>{tr('返回回放')}</button>
  </>;
  return <div className="sprint-replay">
    {pair && <div className="layout-side-picker">
      {['original','candidate'].map(key=><button type="button" key={key} aria-pressed={side===key}
        onClick={()=>{play(false);showSide(key);}}>{tr(key==='candidate'?'候选回放':'原版回放')}</button>)}
    </div>}
    {pair ? <div className="replay-pair" data-side={side}>
      <article><h3>{tr('原版回放')}</h3><canvas ref={original} width="1280" height="800" aria-label={tr('原版回放')}/></article>
      <article><h3>{tr('候选回放')}</h3><canvas ref={canvas} width="1280" height="800" aria-label={tr('候选回放')}/></article>
    </div> : <>
      <canvas ref={canvas} width="1280" height="800" aria-label={tr(board?'关卡试跑':'赛道试跑')}/>
      {!board && <TrackMap track={config.sprint} active={Math.min(17,Math.max(0,Math.floor((frame-first)/interval)))}
        seek={busy?undefined:i=>jump(first+i*interval)}/>}
    </>}
    <div className="sprint-bar">
      <button type="button" className="btn-ghost" disabled={busy} aria-label={tr(playing?'暂停':'播放')}
        onClick={()=>{if(frame===limit) setFrame(0);play(!playing);}}>{playing?'Ⅱ':'▶'}</button>
      <input type="range" aria-label={tr('回放帧')} min="0" max={limit} disabled={busy} value={frame} onChange={e=>jump(+e.target.value)}/>
      <output>{seconds(frame)} / {seconds(limit)}</output>
    </div>
    {mark?.rescued && <div className="sprint-actions landing-events">
      <button type="button" className="btn-ghost" onClick={()=>jump(mark.takeoff-1)}>{tr(mark.event==='crumble'?'碎裂前':mark.event==='spring'?'弹跳前':'起跳前')} · {seconds(mark.takeoff-1)}</button>
      <button type="button" className="btn-ghost" onClick={()=>jump(mark.frame)}>{tr('落地')} · {seconds(mark.frame)}</button>
      <button type="button" className="btn-ghost" onClick={()=>jump(mark.fall)}>{tr('原版掉落')} · {seconds(mark.fall)}</button>
      <button type="button" className="btn-ghost" onClick={()=>{
        jump(mark.takeoff-1);
        pair.timeline.seek(mark.takeoff-1);
        take(pair.timeline.snapshot(1));
      }}>{tr(['crumble','spring'].includes(mark.event)?'从失误前接管':'从起跳前接管')}</button>
    </div>}
    {run?.stages && <div className="sprint-actions">
      {run.stages.map((at,i)=><button type="button" key={at} className="btn-ghost" disabled={busy}
        onClick={()=>jump(run.stages[i-1] || 0)}>{tr(['浮云谷','落霞峰','月光崖'][i])} · {seconds(run.stages[i-1] || 0)}</button>)}
    </div>}
    {pair && !mark && pair.firstChange!=null && <div className="sprint-actions">
      <button type="button" className="btn-ghost" onClick={()=>jump(pair.firstChange)}>
        {tr('跳到首次差异')} · {seconds(pair.firstChange)}
      </button>
    </div>}
    {!pair && <div className="sprint-actions">
      <span>{board?tr('终点得分')+' '+run.score : tr('全程试跑')+' '+proof.perfect+'/3'}</span>
      <button type="button" className="btn-ghost" disabled={busy || frame===limit} onClick={()=>{
        play(false);take(drive.current.state);
      }}>{tr('从这里接管')}</button>
      {capture.supported && <button type="button" className="btn-ghost"
        onClick={()=>{play(false);if(busy) capture.cancel();else capture.start();}}>
        {tr(busy?'取消录制':'录制视频')}</button>}
      {clip && <a href={clip.url} download={'GenPlay-'+(board?genre:'Sprint')+'.'+clip.name.split('.').at(-1)}>{tr('下载视频')}</a>}
      {busy && <small role="status">{tr('正在录制无声视频，请保持页面可见。')}</small>}
      {capture.error && <small role="alert">{tr('录制中断，请保持页面可见并重试。')}</small>}
    </div>}
  </div>;
}

export function SprintDrive({game,proof}) {
  const tr=useI18n();
  const [lag,choose]=useState(0);
  return <section className="sprint-drive">
    <div className="sprint-tabs">
      {proof.runs.map(run=><button type="button" key={run.lag} aria-pressed={lag===run.lag}
        onClick={()=>choose(run.lag)}>{tr('延迟 {n} 帧',{n:run.lag})} · ◆ {run.collected}</button>)}
    </div>
    <Replay key={lag} game={game} proof={proof} lag={lag}/>
  </section>;
}

export function BoardDrive({game,proof}) {
  const tr=useI18n();
  const [index,choose]=useState(0);
  return <section className="sprint-drive">
    <div className="sprint-tabs">
      {proof.runs.map((run,i)=><button type="button" key={run.seed} aria-pressed={index===i}
        onClick={()=>choose(i)}>{tr('路线 {n}',{n:i+1})} · {seconds(run.frames)}</button>)}
    </div>
    <Replay key={index} game={game} run={proof.runs[index]}/>
  </section>;
}

export function LayoutComparison({game,evolution,review,back}) {
  const tr=useI18n();
  const [index,choose]=useState(0);
  const {sprint,boardStudy,recordings}=evolution;
  const [pace,select]=useState('recommended');
  const choices=useMemo(()=>layoutChoices(boardStudy || sprint),[boardStudy,sprint]);
  const selected=choices.find(v=>v.pace===pace) ?? choices[0];
  const candidate=useMemo(()=>({...game,config:selected.board?boardConfig(game.config,selected.board)
    :sprintConfig(game.config,selected.track)}),[game,selected]);
  const recording=useMemo(()=>({...recordings[index],before:game.config}),[index,recordings,game]);
  return <div className="opening-replay sprint-comparison">
    {choices.length>1 && <PacePicker choices={choices} selected={selected} select={select}/>}
    <LayoutEvidence study={selected} board={!!boardStudy} showPace={choices.length===1}/>
    {recordings.length>1 && <div className="round-picker">{recordings.map((r,i)=>
      <button key={r.seed} aria-pressed={index===i} onClick={()=>choose(i)}>{tr('第 {n} 局',{n:i+1})}</button>)}</div>}
    <Replay key={index} game={candidate} recording={recording}/>
    <div className="trial-actions">
      <button className="btn-ghost" onClick={back}>{tr('返回回放')}</button>
      <button className="btn-primary" disabled={!review} onClick={()=>review(selected.pace)}>{tr('生成待确认计划')}</button>
    </div>
  </div>;
}
