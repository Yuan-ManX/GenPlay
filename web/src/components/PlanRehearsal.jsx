import { PatrolEvidence, RoomEvidence, RoomReplay } from './RoomEditor.jsx';
import { MotionEvidence } from './MotionEditor.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n/Language.jsx';
import { api } from '../services/api.js';
import events from '../services/events.js';
import OpeningStudy from './OpeningStudy.jsx';
import { openingConfig, openingProfiles } from '../../../shared/opening.js';
import GamePreview from './GamePreview.jsx';
import { RuleSummary } from './RuleControls.jsx';
import { validResonance } from '../gameplay/resonance.js';

export default function PlanRehearsal({branch,sessionId,planId,close,execute,adopt,adoptPatrol}) {
  const tr=useI18n();
  const dialog=useRef(null);
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  const [view,setView]=useState('plan');
  const base=view==='before';
  const candidate=view==='candidate';
  const check=data?.check;
  const study=data?.opening;
  const patrol=data?.patrol;
  const adjusted=view==='patrol';
  const visit=data && branch?.trials.find(t=>t.returnFirst!=null);
  const returning=view==='return';
  const game=base ? data?.before : data?.game;
  const config=candidate ? openingConfig(game.config,openingProfiles[study.genre],study.choice.value) : game?.config;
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
  },[game,view]);
  return createPortal(<dialog ref={dialog} className="gp-rehearsal" aria-label={tr('试玩完整计划')} onClose={close}>
    <header>
      <strong>{tr('试玩完整计划')}</strong>
      {(data?.before || study?.choice || visit || check?.guide) && <div>
        {data.before && <button aria-pressed={base} onClick={()=>setView('before')}>{tr('改前')}</button>}
        <button aria-pressed={view==='plan'} onClick={()=>setView('plan')}>{tr(visit?'首次试跑':data.before?'改后':'当前计划')}</button>
        {check?.guide && <button aria-pressed={view==='rooms'} onClick={()=>setView('rooms')}>{tr('路线试演')}</button>}
        {patrol && <button aria-pressed={adjusted} onClick={()=>setView('patrol')}>{tr('调整后路线')}</button>}
        {visit && <button aria-pressed={returning} onClick={()=>setView('return')}>{tr('模拟重访')}</button>}
        {study?.choice && <button aria-pressed={candidate} onClick={()=>setView('candidate')}>{tr('试玩开局建议')}</button>}
      </div>}
      <button aria-label={tr('关闭')} onClick={close}>✕</button>
    </header>
    {error ? <p role="alert">{tr(error)}</p> : !game ? <p role="status">{tr('正在试演计划…')}</p> : <>
      {patrol && !base && <PatrolEvidence change={patrol.change}/>}
      {view==='rooms' || adjusted ? <RoomReplay key={view}
        config={adjusted ? {...config,phaseRooms:patrol.rooms} : config}
        guide={adjusted ? patrol.guide : check.guide}/> :
      <GamePreview key={view} game={{...game,config,trialSeed:visit?.seed ?? check?.seed,beacons:returning ? visit.lit : undefined}}/>}
      <div className="gp-rehearsal-stats">
        {game.theme?.name && <strong>{tr(game.theme.name)}</strong>}
        {Number.isFinite(config?.player?.hp) && <span>{tr('生命值')} {config.player.hp}</span>}
        {Number.isFinite(config?.player?.speed) && <span>{tr('移速')} {config.player.speed}</span>}
        {Number.isFinite(game.config?.enemy?.speed) && <span>{tr('敌人速度')} {game.config.enemy.speed}</span>}
      </div>
      {validResonance(game.genre,game.config?.resonance) && <RuleSummary genre={game.genre} rule={game.config.resonance}/>}
      {!base && study && <OpeningStudy study={study}/>}
      {view==='plan' && check && <div className="gp-rehearsal-stats">
        <span>{tr('引擎试玩')} · {check.frames} {tr('帧')}</span>
        <span>{tr('种子')} {check.seed}</span>
        <span>{tr('得分')} {check.score}</span>
        <RoomEvidence guide={check.guide}/>
        <MotionEvidence report={check.companion}/>
        {check.resonance && <span>{tr('试跑触发')} {check.resonance.matched}/3</span>}
        {check.issues.map((issue,i)=><span key={i} role="alert">{issue}</span>)}
      </div>}
    </>}
    <footer>
      <small>{tr('试演不计入存档')}</small>
      <button onClick={close}>{tr('返回计划')}</button>
      {adjusted && <button className="btn-primary" onClick={()=>adoptPatrol(patrol.change)}>{tr('采用守卫调整')}</button>}
      {candidate && <button className="btn-primary" onClick={()=>adopt(study)}>{tr('将开局建议加入计划')}</button>}
      {data && (view==='plan' || returning) && <button className="btn-primary" onClick={()=>{close();execute();}}>{tr(visit?'另存分支':'开始执行')}</button>}
    </footer>
  </dialog>,document.body);
}
