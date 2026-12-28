import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { openingConfig, openingProfiles } from '../../../shared/opening.js';
import { actionsFor, decodeInput } from '../gameplay/evolution.js';
import { createTimeline } from '../gameplay/trials.js';
import { useI18n } from '../i18n/Language.jsx';
import OpeningStudy from './OpeningStudy.jsx';

export default function OpeningReplay({game,study,recordings,review,back}) {
  const tr=useI18n();
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [frame,setFrame]=useState(0);
  const [mismatch,setMismatch]=useState(false);
  const canvases=useRef([]);
  const timeline=useRef(null);
  const [excluded,setExcluded]=useState(false);
  const {choice,original}=study;
  const replay=excluded ? study.replay.excluded : study.replay;
  const round=replay.rounds[index];
  const recording=recordings[index];
  const profile=openingProfiles[game.genre];
  const value=replay.value;
  const length=recording.tape.length;
  const pivot=round?.outcome==='worse' && round.next.status==='结束'
    ? round.next.frame : round?.next?.first ?? round?.base.first ?? length;

  useLayoutEffect(()=>{
    if (!value || !round || replay.rounds.length!==recordings.length) {
      setMismatch(!!value);
      return;
    }
    const {seed,tape}=recording;
    const trial=createTimeline(game,seed,[{config:game.config},{config:openingConfig(game.config,profile,value)}]);
    const actions=actionsFor(game.genre);
    for (const mask of tape) trial.record(decodeInput(actions,mask));
    // Another window may have submitted a different group for this game.
    const matches=trial.results().every(({frame,status,score},i)=>{
      const expected=i ? round.next : round.base;
      return frame===expected.frame && status===expected.status && score===expected.score;
    });
    setMismatch(!matches);
    if (!matches) return;
    const contexts=canvases.current.slice(0,2).map(node=>node.getContext('2d'));
    timeline.current=next=>{
      trial.seek(next);
      trial.draw(contexts,tr);
      setFrame(trial.frame);
    };
    timeline.current(pivot);
    return ()=>{timeline.current=null;};
  },[game,profile,value,recording,round,pivot,tr,recordings,replay]);

  useEffect(()=>{
    if (!playing) return;
    const start=performance.now();
    let raf;
    function tick(now) {
      const next=Math.min(length,Math.floor((now-start)*.06));
      timeline.current?.(next);
      if (next===length) setPlaying(false);
      else raf=requestAnimationFrame(tick);
    }
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
  },[playing,length]);

  function seek(next) {
    setPlaying(false);
    timeline.current?.(next);
  }

  return <div className="opening-replay">
    {value && <div hidden={mismatch}>
      {study.replay.excluded && <div className="round-picker replay-switch">
        {[false,true].map(discarded=><button key={String(discarded)} aria-pressed={excluded===discarded}
          onClick={()=>{
            setPlaying(false);
            setExcluded(discarded);
            if (discarded) setIndex(study.replay.excluded.rounds.findIndex(r=>r.outcome==='worse'));
          }}>
          {tr(discarded ? '查看退步方案' : '建议参数')} · {discarded ? study.replay.excluded.value : choice.value}
        </button>)}
      </div>}
      <div className="round-picker" role="group" aria-label={tr('选择实玩回放')}>
        {recordings.map(({seed},i)=><button key={seed} aria-pressed={index===i}
          onClick={()=>{setPlaying(false);setIndex(i);}}>{tr('第 {n} 局',{n:i+1})}</button>)}
      </div>
      <div className="replay-pair">
        {[original,value].map((number,i)=><article key={i}>
          <h3>{tr(i ? choice && !excluded ? '建议参数' : '未采用' : '原版')}<b>{tr(profile.label)} {number}</b></h3>
          <canvas width="640" height="400" ref={el=>{canvases.current[i]=el;}}
            aria-label={tr(i ? '候选回放':'原版回放')}/>
        </article>)}
      </div>
      <div className="trial-time">
        <b>{(frame/60).toFixed(2)}s / {(length/60).toFixed(2)}s</b>
        <button className="btn-ghost" onClick={()=>playing ? seek(frame) : setPlaying(true)}>
          {tr(playing ? '暂停':'从头回放')}
        </button>
        <button className="btn-ghost" onClick={()=>seek(pivot)}>{tr('关键帧')} · {pivot}</button>
      </div>
      <input type="range" aria-label={tr('回放帧')} min="0" max={length} value={frame}
        onChange={e=>seek(Number(e.target.value))}/>
    </div>}
    {mismatch ? <p role="alert">{tr('录制与复测结果不一致，请重新打开作品再录一局')}</p>
      : <OpeningStudy study={study} replay={replay}/>}
    <div className="trial-actions">
      <button className="btn-ghost" onClick={back}>{tr('返回回放')}</button>
      {!mismatch && !excluded && choice && <button className="btn-primary" disabled={!review} onClick={review}>{tr('生成待确认计划')}</button>}
    </div>
  </div>;
}
