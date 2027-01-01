import { useEffect, useRef, useState } from 'react';
import { createPilot, probeResonance } from '../../../agent/core/resonanceProbe.js';
import { campaignConfig } from '../../../shared/campaignDesign.js';
import { scopeStart } from '../gameplay/practice.js';
import { withCampaignRule, resonanceEvents, resonanceGifts } from '../gameplay/resonance.js';
import { useI18n } from '../i18n/Language.jsx';
import { api } from '../services/api.js';
import '../styles/routes.css';

function Replay({genre,config,seed,index,attempt,back,scene}) {
  const tr=useI18n();
  const canvas=useRef(null);
  const pilot=useRef(null);
  const first=back ? attempt.returnFirst : attempt.first;
  const [frame,setFrame]=useState(first ?? Math.min(120,attempt.frames));
  const [playing,setPlaying]=useState(false);
  const [end,setEnd]=useState(back ? 900 : attempt.frames);
  useEffect(()=>{
    if(!pilot.current || frame<pilot.current.frame) {
      pilot.current={run:createPilot(genre,config,seed,index,back ? attempt.lit : [],back ? attempt.paths : undefined,scene),frame:0};
    }
    const {run}=pilot.current;
    const {frames}=run.advance(frame);
    pilot.current.frame=frames;
    if(run.state.over) setEnd(frames);
    if(frames<frame) setFrame(frames);
    if(frames>=end || run.state.over) setPlaying(false);
    const ctx=canvas.current.getContext('2d');
    ctx.save();
    ctx.scale(2,2);
    run.render(ctx,tr);
    ctx.restore();
  },[frame,tr,end,genre,config,seed,index,back,attempt]);
  useEffect(()=>{
    if(!playing) return;
    const start=performance.now();
    let raf;
    function animate(now) {
      setFrame(Math.min(end,frame+Math.floor((now-start)*.06)));
      raf=requestAnimationFrame(animate);
    }
    raf=requestAnimationFrame(animate);
    return ()=>cancelAnimationFrame(raf);
  },[playing,end]);
  function seek(n) { setPlaying(false); setFrame(n); }
  const rule=scene?.scope ? config.stageRules[scene.scope] : config.resonance;
  const gift=back ? rule.returnGift : rule.gift;
  return <>
    <canvas width="1280" height="800" ref={canvas} aria-label={tr('路线回放')}/>
    <div className="gp-route-scrub">
      <button type="button" aria-label={tr(playing?'暂停':'继续回放')} onClick={()=>{
        if(frame>=end) setFrame(0);
        setPlaying(!playing);
      }}>{playing?'Ⅱ':'▶'}</button>
      <input type="range" aria-label={tr('回放帧')} min="0" max={end} value={frame} onChange={e=>seek(+e.target.value)}/>
      <span>{(frame/60).toFixed(1)}s</span>
    </div>
    {first!=null ? <button type="button" className="gp-trigger" onClick={()=>seek(first)}>
      ✦ {tr('首次触发')} · {(first/60).toFixed(2)}s · {tr(resonanceGifts[gift])}
    </button> : <small>{tr('本局未触发')}</small>}
  </>;
}

export function RouteReport({genre,config,seed,trial,change}) {
  const tr=useI18n();
  const [index,setIndex]=useState(()=>Math.max(0,trial.attempts.findIndex(a=>a.hits)));
  const [back,setBack]=useState(false);
  const attempt=trial.attempts[index];
  const alt=trial.alternative;
  return <div className="gp-routes">
    <small aria-live="polite">{tr('试跑触发')} {trial.matched}/3 · {tr('模拟重访')} {trial.returnMatched}/3 · {tr('种子')} {seed}</small>
    <div className="gp-routes-pick">{trial.attempts.map(({hits},i)=>
      <button type="button" key={i} aria-pressed={index===i} onClick={()=>{setIndex(i);setBack(false);}}>
        {String(i+1).padStart(2,'0')} ✦×{hits}
      </button>)}</div>
    <Replay scene={trial.scene} key={index+':'+back} {...{genre,config,seed,index,attempt,back}}/>
    <div className="gp-routes-pick">
      <button type="button" aria-pressed={!back} onClick={()=>setBack(false)}>{tr('首次试跑')}</button>
      <button type="button" aria-pressed={back} disabled={!attempt.lit.length} onClick={()=>setBack(true)}>{tr('模拟重访')}</button>
    </div>
    {alt && <div className="gp-route-option">
      <span>{alt.chain.map(key=>tr(resonanceEvents[genre][key])).join(' → ')} · {alt.span}s</span>
      <small>{tr('试跑触发')} {trial.matched}/3 → {alt.matched}/3</small>
      {change && <button type="button" onClick={()=>change({chain:alt.chain,span:alt.span})}>{tr('采用试跑建议')}</button>}
    </div>}
  </div>;
}

export function DesignTrial({params,genre,gameId,sourceVersion,seed,change}) {
  const tr=useI18n();
  const [report,setReport]=useState(null);
  const [busy,setBusy]=useState(false);
  const current=report?.params===params && report.seed===seed ? report : null;
  async function rehearse() {
    setBusy(true);
    try {
      const game=gameId && (await api.getGame(gameId)).game;
      if(gameId && (game?.genre!==genre || (sourceVersion!==undefined && sourceVersion!==(game.updatedAt ?? null)))) {
        throw new Error(tr('版本已变化'));
      }
      const config=gameId ? withCampaignRule(game.config,params) : campaignConfig(params);
      const scene={scope:params.scope,practice:scopeStart(genre,params.scope)};
      setReport({params,seed,config,trial:probeResonance(genre,config,seed,scene)});
    } catch(error) { setReport({params,seed,error:error.message}); }
    finally { setBusy(false); }
  }
  return <div className="gp-design-trial">
    <button type="button" disabled={busy} onClick={()=>current ? setReport(null) : rehearse()}>
      {current ? tr('收起试跑') : '▷ '+tr('独立试跑')}
    </button>
    {current?.error && <small role="alert">{current.error}</small>}
    {current?.trial && <>
      <small>{tr('仅试跑本步，不写入世界记忆。')}</small>
      <RouteReport genre={genre} seed={seed} config={current.config} trial={current.trial} change={change}/>
    </>}
  </div>;
}
