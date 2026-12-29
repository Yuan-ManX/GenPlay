import { useEffect, useMemo, useRef, useState } from 'react';
import { companionChannels, companionEases, companionGenres, companionPalettes, companionStates,
  drawCompanion, isCompanion, makeCompanion, samplePose } from '../gameplay/companion.js';
import { useI18n } from '../i18n/Language.jsx';
import '../styles/motion.css';

const palettes={ember:'琥珀橙',frost:'冰川蓝',mint:'薄荷绿',bloom:'蔷薇粉'};
const channels=Object.entries(companionChannels);
const actionNames={shooter:'脉冲',adventure:'冲刺',weave:'冲刺',platformer:'跳跃',racing:'换道',breakout:'发球与回弹',snake:'转向'};
const roundPose=pose=>Object.fromEntries(channels.map(([k])=>[k,Math.round(pose[k])]));

export function MotionEvidence({report}) {
  const tr=useI18n();
  if (!report) return null;
  return <span className="gp-motion-evidence">{tr('动态伙伴')} · {['action','score','hurt'].map(k=>
    <span key={k} title={report.first[k]===undefined ? tr('未触发') : tr('首次触发帧')+' '+report.first[k]}>
      {tr(companionStates[k])} × {report.counts[k]}</span>)}</span>;
}

export function MotionSummary({spec}) {
  const tr=useI18n();
  return <span className="gp-motion-summary">
    <i style={{background:companionPalettes[spec.palette][1]}}/>{tr(palettes[spec.palette])} ·
    {Object.values(spec.clips).reduce((n,c)=>n+c.keys.length,0)} {tr('关键帧')}
  </span>;
}

function Stage({spec,mode,at}) {
  const canvas=useRef(null);
  const color=companionPalettes[spec.palette][1];
  const tr=useI18n();
  useEffect(()=>{
    const c=canvas.current.getContext('2d');
    c.setTransform(2,0,0,2,0,0);
    c.clearRect(0,0,400,240);
    const pose=samplePose(spec.clips[mode],at);
    c.save();
    c.translate(200,207); c.scale(1,.17);
    const shadow=c.createRadialGradient(0,0,0,0,0,83);
    shadow.addColorStop(0,color+'63'); shadow.addColorStop(1,color+'00');
    c.globalAlpha=.8-pose.lift*.008;
    c.fillStyle=shadow; c.fillRect(-84,-84,168,168);
    c.restore();
    drawCompanion(c,200,120,1.32,spec,pose,mode);
  },[spec,mode,at,color]);
  return <div className="motion-stage" style={{'--tint':color}}>
    <canvas width="800" height="480" ref={canvas} aria-label={tr('动态伙伴')}/>
    <span className="motion-cross" aria-hidden="true">＋</span>
    <span className="motion-cross" aria-hidden="true">＋</span>
  </div>;
}

function Timeline({clip,at,seek,shift}) {
  const tr=useI18n();
  const drag=useRef(null);
  const curves=useMemo(()=>channels.map(([prop,[,min,max]])=>(
    Array.from({length:101},(_,i)=>i+','+(36-32*(samplePose(clip,i)[prop]-min)/(max-min))).join(' ')
  )),[clip]);
  function point(e) {
    const r=e.currentTarget.getBoundingClientRect();
    return Math.min(100,Math.max(0,Math.round((e.clientX-r.left)*100/r.width)));
  }
  function move(e) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (drag.current==null) seek(point(e));
    else shift(drag.current,point(e));
  }
  return <div className="motion-track" onPointerDown={e=>{
    if (e.button!==0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const i=e.target.closest('[data-key]')?.dataset.key;
    drag.current=i==null ? null : Number(i);
    seek(i==null ? point(e) : clip.keys[i].at);
  }} onPointerMove={move}>
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
      {curves.map((points,i)=><polyline key={i} points={points} fill="none" stroke={'var(--ch'+i+')'}
        strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>)}
    </svg>
    <i className="motion-cursor" style={{left:at+'%'}}/>
    {clip.keys.map(({at:time},i)=>
      <button key={i} type="button" data-key={i} aria-label={tr('关键帧')+' '+time+'%'} aria-pressed={time===at}
        style={{left:time+'%'}} onClick={e=>{if(!e.detail) seek(time);}}
        onKeyDown={e=>{
          if (!['ArrowRight','ArrowLeft'].includes(e.key)) return;
          e.preventDefault(); shift(i,time+(e.key==='ArrowRight'?1:-1));
        }}/>)}
  </div>;
}

export function MotionEditor({spec,onChange,genre,active=true}) {
  const tr=useI18n();
  const [mode,setMode]=useState('idle');
  const [playing,play]=useState(()=>!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [at,position]=useState(0);
  const [past,history]=useState([]);
  const [future,redo]=useState([]);
  const batch=useRef(false);
  const clip=spec.clips[mode];
  const keys=clip.keys;
  const index=keys.findIndex(k=>k.at===at);
  const full=index<0 && keys.length>=8;
  const pose=roundPose(samplePose(clip,at));
  useEffect(()=>{
    if (!active || !playing) return;
    let id,last;
    const tick=now=>{
      if (last!=null) {
        const elapsed=Math.min(now-last,80);
        position(t=>(t+elapsed*6/clip.duration)%100);
      }
      last=now;
      id=requestAnimationFrame(tick);
    };
    id=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(id);
  },[active,playing,clip.duration]);
  function seek(time) { play(false); position(Math.round(time)); }
  function commit(next) {
    if (!batch.current) history(prev=>[...prev.slice(-29),{spec,mode}]);
    redo([]);
    onChange(next);
  }
  function restore(stack,setStack,reverse) {
    const prev=stack.at(-1);
    setStack(stack.slice(0,-1));
    reverse(items=>[...items,{spec,mode}]);
    seek(0); setMode(prev.mode); onChange(prev.spec);
  }
  function update(changes) {
    commit({...spec,clips:{...spec.clips,[mode]:{...clip,...changes}}});
  }
  function changePose(changes) {
    const time=Math.round(at);
    if (keys.length>=8 && !keys.some(k=>k.at===time)) return;
    seek(time);
    const key={at:time,...roundPose(samplePose(clip,time)),...changes};
    update({keys:[...keys.filter(k=>k.at!==time),key].sort((a,b)=>a.at-b.at)});
  }
  function shift(i,time) {
    if (i===0 || i===keys.length-1) return;
    const next=Math.max(keys[i-1].at+1,Math.min(keys[i+1].at-1,time));
    if (keys[i].at===next) return;
    seek(next);
    update({keys:keys.map((k,j)=>j===i ? {...k,at:next} : k)});
    batch.current=true;
  }
  return <div className="gp-motion" onPointerDownCapture={()=>{batch.current=false;}}
    onPointerUpCapture={()=>{batch.current=false;}} onPointerCancelCapture={()=>{batch.current=false;}}
    onKeyDownCapture={()=>{batch.current=false;}}>
    <div className="motion-modes">
      {Object.entries(companionStates).map(([k,name])=><button type="button" key={k} aria-pressed={mode===k}
        onClick={()=>{setMode(k);position(0);play(true);}}>{tr(k==='action' ? actionNames[genre] || name : name)}</button>)}
    </div>
    <div className="motion-grid">
      <div className="motion-scene">
        <Stage spec={spec} mode={mode} at={at}/>
        <div className="motion-palette">
          {Object.entries(companionPalettes).map(([k,[,color]])=>
            <button type="button" key={k} style={{'--swatch':color}} aria-pressed={k===spec.palette}
              title={tr(palettes[k])} aria-label={tr(palettes[k])} onClick={()=>commit({...spec,palette:k})}/>)}
        </div>
      </div>
      <div className="motion-inspector">
        <div className="motion-transport">
          <button type="button" className="motion-play" aria-label={tr(playing?'暂停':'播放')}
            onClick={()=>playing ? seek(at) : play(true)}>{playing?'Ⅱ':'▶'}</button>
          <output>{Math.round(at*clip.duration/100)} / {clip.duration} f</output>
          <button type="button" title={tr('撤销')} aria-label={tr('撤销')} disabled={!past.length}
            onClick={()=>restore(past,history,redo)}>↶</button>
          <button type="button" title={tr('重做')} aria-label={tr('重做')} disabled={!future.length}
            onClick={()=>restore(future,redo,history)}>↷</button>
        </div>
        <Timeline clip={clip} at={at} seek={seek} shift={shift}/>
        <div className="motion-row">
          <button type="button" disabled={full || index===0 || index===keys.length-1}
            onClick={()=>index<0 ? changePose({}) : update({keys:keys.filter((_,i)=>i!==index)})}>
            {index<0?'＋':'−'} {tr('关键帧')}</button>
          <select aria-label={tr('插值')} value={clip.ease} onChange={e=>update({ease:e.target.value})}>
            {Object.entries(companionEases).map(([k,name])=><option key={k} value={k}>{tr(name)}</option>)}
          </select>
        </div>
        <label><span>{tr('时长')}</span><input type="range" min="12" max="150" value={clip.duration}
          onChange={e=>{update({duration:Number(e.target.value)});batch.current=true;}}/>
          <output>{(clip.duration/60).toFixed(2)}s</output></label>
        {channels.map(([key,[name,min,max]],i)=><label key={key} style={{'--channel':'var(--ch'+i+')'}}>
          <span>{tr(name)}</span>
          <input type="range" min={min} max={max} value={pose[key]} disabled={full}
            onPointerDown={()=>seek(at)} onChange={e=>{changePose({[key]:Number(e.target.value)});batch.current=true;}}/>
          <output>{pose[key]}{key==='tilt'?'°':''}</output>
        </label>)}
      </div>
    </div>
  </div>;
}

export default function MotionPanel({game,setGame,onTry,ask,active}) {
  const tr=useI18n();
  const enabled=isCompanion(game.config?.companion);
  const [sample,setSample]=useState(()=>makeCompanion());
  if (!companionGenres.includes(game.genre)) return <p>{tr('当前玩法暂不支持动态伙伴。')}</p>;
  function apply(spec) {
    setGame(current=>{
      // Saving merges config fields. An explicit null also clears a saved actor.
      return {...current,config:{...current.config,companion:spec}};
    });
  }
  return <section className="motion-panel">
    <div className="motion-heading">
      <h3>{tr('动态伙伴')}</h3>
      {!enabled && <button type="button" className="btn-ghost" onClick={ask}>{tr('让 Agent 起草')}</button>}
      {enabled && <button type="button" className="btn-ghost" onClick={()=>{setSample(game.config.companion);apply(null);}}>{tr('移除')}</button>}
      <button type="button" className="btn-primary" onClick={()=>{if (!enabled) apply(sample);onTry();}}>
        {tr(enabled?'试玩':'加入并试玩')}</button>
    </div>
    <MotionEditor active={active} genre={game.genre} spec={enabled ? game.config.companion : sample} onChange={enabled ? apply : setSample}/>
    <p>{tr(enabled?'保存作品后，伙伴将随游戏一起导出。':'当前是动作草稿，加入作品后再保存。')}</p>
  </section>;
}
