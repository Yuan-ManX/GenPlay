import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n/Language.jsx';
import { api } from '../services/api.js';
import events from '../services/events.js';
import GamePreview from './GamePreview.jsx';
import { RuleSummary } from './RuleControls.jsx';
import { validResonance } from '../gameplay/resonance.js';

export default function PlanRehearsal({sessionId,planId,close,execute}) {
  const tr=useI18n();
  const dialog=useRef(null);
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  const [base,setBase]=useState(false);
  const game=base ? data?.before : data?.game;
  const check=data?.check;
  useEffect(()=>{
    const abort=new AbortController();
    const node=dialog.current;
    node.showModal();
    events.emit('studio:rehearsing',true);
    api.rehearse(sessionId,planId,abort.signal).then(result=>{
      if (!abort.signal.aborted) setData(result);
    }).catch(err=>{ if (!abort.signal.aborted) setError(err.message); });
    return ()=>{
      abort.abort();
      events.emit('studio:rehearsing',false);
    };
  },[sessionId,planId]);
  useEffect(()=>{
    if (game) dialog.current.querySelector('canvas')?.focus({preventScroll:true});
  },[game]);
  return createPortal(<dialog ref={dialog} className="gp-rehearsal" aria-label={tr('试玩完整计划')} onClose={close}>
    <header>
      <strong>{tr('试玩完整计划')}</strong>
      {data?.before && <div>
        <button aria-pressed={base} onClick={()=>setBase(true)}>{tr('改前')}</button>
        <button aria-pressed={!base} onClick={()=>setBase(false)}>{tr('改后')}</button>
      </div>}
      <button aria-label={tr('关闭')} onClick={close}>✕</button>
    </header>
    {error ? <p role="alert">{tr(error)}</p> : !game ? <p role="status">{tr('正在试演计划…')}</p> : <>
      <GamePreview key={base?'before':'after'} game={game}/>
      <div className="gp-rehearsal-stats">
        {game.theme?.name && <strong>{tr(game.theme.name)}</strong>}
        {Number.isFinite(game.config?.player?.hp) && <span>{tr('生命值')} {game.config.player.hp}</span>}
        {Number.isFinite(game.config?.player?.speed) && <span>{tr('移速')} {game.config.player.speed}</span>}
        {Number.isFinite(game.config?.enemy?.speed) && <span>{tr('敌人速度')} {game.config.enemy.speed}</span>}
      </div>
      {validResonance(game.genre,game.config?.resonance) && <RuleSummary genre={game.genre} rule={game.config.resonance}/>}
      {!base && check && <div className="gp-rehearsal-stats">
        <span>{tr('引擎试玩')} · {check.frames} {tr('帧')}</span>
        <span>{tr('种子')} {check.seed}</span>
        <span>{tr('得分')} {check.score}</span>
        {check.resonance && <span>{tr('试跑触发')} {check.resonance.matched}/3</span>}
        {check.issues.map((issue,i)=><span key={i} role="alert">{issue}</span>)}
      </div>}
    </>}
    <footer>
      <small>{tr('试演不计入存档')}</small>
      <button onClick={close}>{tr('返回计划')}</button>
      {data && !base && <button className="btn-primary" onClick={()=>{close();execute();}}>{tr('开始执行')}</button>}
    </footer>
  </dialog>,document.body);
}
