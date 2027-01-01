import { recordingScope, scopeStart } from '../gameplay/practice.js';
import { sceneTitle } from './CampaignScope.jsx';
import { sprintSkies, validSprint } from '../gameplay/sprint.js';
import { BoardDrive, SprintDrive, Replay } from './RouteStudio.jsx';
import { PatrolEvidence, RoomEvidence, RoomReplay } from './RoomEditor.jsx';
import { MotionEvidence } from './MotionEditor.jsx';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n/Language.jsx';
import { api } from '../services/api.js';
import events from '../services/events.js';
import OpeningStudy from './OpeningStudy.jsx';
import { openingConfig, openingProfiles } from '../../../shared/opening.js';
import GamePreview from './GamePreview.jsx';
import { RuleSummary } from './RuleControls.jsx';
import { validResonance } from '../gameplay/resonance.js';

const CampaignStudio=lazy(()=>import('./CampaignStudio.jsx'));

export default function PlanRehearsal({branch,campaign,revise,sessionId,planId,close,execute,adopt,adoptPatrol}) {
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
  const [round,selectRound]=useState(()=>Math.max(0,branch?.trials.findIndex(t=>t.returnFirst!=null) ?? 0));
  const visit=data && branch?.trials[round];
  const scope=branch?.rule.scope || data?.scope;
  const practice=visit?.practice ?? (data && scope && !visit ? scopeStart(data.game.genre,scope) : undefined);
  const returning=view==='return';
  const game=base ? data?.before : data?.game;
  const phase=recordingScope(game?.genre,practice);
  const rule=game?.config.stageRules?.[phase] || game?.config.stageRules?.[practice?.stage ?? 1] || game?.config.resonance;
  const config=candidate ? openingConfig(game.config,openingProfiles[study.genre],study.choice.value) : game?.config;
  const routes=data?.boardProof;
  const landing=data?.landingProof;
  const track=game?.genre==='racing' && validSprint(config?.sprint) && config.sprint;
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
  },[game,view,round]);
  if(campaign) return createPortal(<dialog ref={dialog} className="gp-rehearsal director" aria-label={tr('战役导演')} onClose={close}>
    {error ? <p role="alert">{tr(error)}</p> :
      <Suspense fallback={<p role="status">{tr('正在试演计划…')}</p>}>
        {data ? <CampaignStudio {...{data,campaign,close,execute,revise}}/> : <p role="status">{tr('正在试演计划…')}</p>}
      </Suspense>}
    {!data && <footer><button onClick={close}>{tr('返回计划')}</button></footer>}
  </dialog>,document.body);
  return createPortal(<dialog ref={dialog} className="gp-rehearsal" aria-label={tr('试玩完整计划')} onClose={close}>
    <header>
      <strong>{tr('试玩完整计划')}</strong>
      {(data?.before || landing || routes || data?.sprintProof || study?.choice || visit || check?.guide) && <div>
        {data.before && <button aria-pressed={base} onClick={()=>setView('before')}>{tr('改前')}</button>}
        <button aria-pressed={view==='plan'} onClick={()=>setView('plan')}>{tr(visit?'首次试跑':data.before?'改后':'当前计划')}</button>
        {landing && <button aria-pressed={view==='landing'} onClick={()=>setView('landing')}>{tr('三关试跑')}</button>}
        {routes && <button aria-pressed={view==='board'} onClick={()=>setView('board')}>{tr('关卡试跑')}</button>}
        {data.sprintProof && <button aria-pressed={view==='sprint'} onClick={()=>setView('sprint')}>{tr('赛道试跑')}</button>}
        {check?.guide && <button aria-pressed={view==='rooms'} onClick={()=>setView('rooms')}>{tr('路线试演')}</button>}
        {patrol && <button aria-pressed={adjusted} onClick={()=>setView('patrol')}>{tr('调整后路线')}</button>}
        {visit && <button disabled={!visit.lit.length} aria-pressed={returning} onClick={()=>setView('return')}>{tr('模拟重访')}</button>}
        {study?.choice && <button aria-pressed={candidate} onClick={()=>setView('candidate')}>{tr('试玩开局建议')}</button>}
      </div>}
      <button aria-label={tr('关闭')} onClick={close}>✕</button>
    </header>
    {error ? <p role="alert">{tr(error)}</p> : !game ? <p role="status">{tr('正在试演计划…')}</p> : <>
      {visit && ['plan','return','before'].includes(view) && <div className="round-picker">
        {branch.trials.map((t,i)=><button key={t.seed} aria-pressed={round===i} onClick={()=>{
          selectRound(i);
          if(returning && !t.lit.length) setView('plan');
        }}>{tr('第 {n} 局',{n:i+1})} · {sceneTitle(game.genre,config,recordingScope(game.genre,t.practice) ||
          (game.genre==='shooter'?'1.wave':'1'),tr)}</button>)}
      </div>}
      {patrol && !base && <PatrolEvidence change={patrol.change}/>}
      {view==='landing' ? <Replay game={game} run={landing}/> :
      view==='board' ? <BoardDrive game={game} proof={routes}/> :
      view==='sprint' ? <SprintDrive game={game} proof={data.sprintProof}/> :
      view==='rooms' || adjusted ? <RoomReplay key={view}
        config={adjusted ? {...config,phaseRooms:patrol.rooms} : config}
        guide={adjusted ? patrol.guide : check.guide}/> :
      <GamePreview key={view+round} game={{...game,config,practice,trialSeed:visit?.seed ?? check?.seed,beacons:returning ? visit.lit : undefined,paths:returning ? visit.paths : undefined}}/>}
      <div className="gp-rehearsal-stats">
        {game.theme?.name && <strong>{tr(game.theme.name)}</strong>}
        {track && <><strong>{tr(sprintSkies[track.sky])}</strong>
          <span>{tr('基准间隔')} {track.beat} {tr('帧')}</span></>}
        {game.genre==='racing' && <span>{tr('障碍速度')} {config?.obstacle?.speed || 3.2}</span>}
        {game.genre!=='racing' && Number.isFinite(config?.player?.hp) && <span>{tr('生命值')} {config.player.hp}</span>}
        {game.genre!=='racing' && Number.isFinite(config?.player?.speed) && <span>{tr('移速')} {config.player.speed}</span>}
        {Number.isFinite(game.config?.enemy?.speed) && <span>{tr('敌人速度')} {game.config.enemy.speed}</span>}
      </div>
      {validResonance(game.genre,rule) && <RuleSummary genre={game.genre} config={config} rule={rule}/>}
      {!base && study && <OpeningStudy study={study}/>}
      {view==='plan' && check && <div className="gp-rehearsal-stats">
        {landing && <strong>{tr('三关无伤通过')} · {(landing.frames/60).toFixed(2)}s</strong>}
        {routes && <strong>{tr('全程试跑')} 2/2</strong>}
        {data.sprintProof && <strong>{tr('全程试跑')} {data.sprintProof.perfect}/3</strong>}
        <span>{tr(data.sprintProof || landing || routes?'固定输入':'引擎试玩')} · {check.frames} {tr('帧')}</span>
        {(track || landing || routes) && <span>{tr({over:'已结束',running:'仍在运行',won:'通关'}[check.outcome] || '未完成')}</span>}
        <span>{tr('种子')} {check.seed}</span>
        <span>{tr('得分')} {check.score}</span>
        <RoomEvidence guide={check.guide}/>
        <MotionEvidence report={check.companion}/>
        {check.resonance && !scope && <span>{tr('试跑触发')} {check.resonance.matched}/3</span>}
        {check.issues.map((issue,i)=><span key={i} role="alert">{issue}</span>)}
      </div>}
    </>}
    <footer>
      <small>{tr('试演不计入存档')}</small>
      <button onClick={close}>{tr('返回计划')}</button>
      {adjusted && <button className="btn-primary" onClick={()=>adoptPatrol(patrol.change)}>{tr('采用守卫调整')}</button>}
      {candidate && <button className="btn-primary" onClick={()=>adopt(study)}>{tr('将开局建议加入计划')}</button>}
      {data && (view==='plan' || returning) && <button className="btn-primary" onClick={()=>{close();execute();}}>{tr(visit || ((data.sprintProof || landing || routes) && data.before)?'另存分支':'开始执行')}</button>}
    </footer>
  </dialog>,document.body);
}
