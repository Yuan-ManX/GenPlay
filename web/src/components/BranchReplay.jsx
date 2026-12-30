import { api } from '../services/api.js';
import { RuleControls } from './RuleControls.jsx';
import { adaptPattern } from '../gameplay/rulePatterns.js';
import { createAudioRuntime } from '../gameplay/audio.js';
import { prepareRounds, testBranch } from '../../../shared/branchReplay.js';
import '../styles/branch.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { actionsFor, decodeInput } from '../gameplay/evolution.js';
import { createTimeline } from '../gameplay/trials.js';
import { resonanceSeed, resonanceColors, resonanceEvents, resonanceGifts } from '../gameplay/resonance.js';
import { useI18n } from '../i18n/Language.jsx';

const time=n=>n==null ? '—' : (n/60).toFixed(2)+'s';

export function BranchEvidence({branch}) {
  const tr=useI18n();
  return <section className="gp-opening gp-branch-evidence">
    <div><strong>{tr('实玩分支')} {branch.option}</strong>
      <span>{tr('录制中出现 {n} 次',{n:branch.count})}</span></div>
    <table>
      <thead><tr><th>{tr('实玩操作回放')}</th><th>{tr('首访触发')}</th><th>{tr('模拟重访')}</th></tr></thead>
      <tbody>{branch.trials.map((run,i)=><tr key={run.seed}>
        <th>{tr('第 {n} 局',{n:i+1})}</th><td>{time(run.first)}</td><td>{time(run.returnFirst)}</td>
      </tr>)}</tbody>
    </table>
    <small>{tr('独立试跑')} · {tr('首访触发')} {branch.simulation.matched}/3 · {tr('模拟重访')} {branch.simulation.returnMatched}/3</small>
  </section>;
}

const slot='genplay:pattern:1';
function readPattern() {
  try { return JSON.parse(localStorage.getItem(slot)); } catch { return null; }
}

function Timeline({trial,rule,change,length,frame,seek,which,setWhich,muted,reduced,audition}) {
  const tr=useI18n();
  const tracks=[['触发',null],['角色','actorDelay'],['镜头','cameraDelay'],['动效','fxDelay'],['音效','cueDelay']];
  return <div className="branch-timeline">
    <div className="round-picker">
      {['首访触发','模拟重访'].map((title,i)=><button key={title} aria-pressed={which===i}
        onClick={()=>{setWhich(i);seek(trial.triggers[i][0] ?? 0);}}>{tr(title)} · {trial.triggers[i].length}</button>)}
    </div>
    {tracks.map(([title,key])=>{
      const delay=Math.max(0,rule[key] || 0);
      const optional=key==='actorDelay' || key==='cameraDelay';
      const enabled=!optional || rule[key]>=0;
      const inactive=key==='cueDelay' ? rule.cue==='silent' || muted : key && reduced;
      const disabled=inactive || !enabled;
      return <div className="branch-track" key={title}>
        <label>{optional && <input type="checkbox" checked={enabled} disabled={inactive}
          onChange={e=>change({[key]:e.target.checked?delay:-1})}/>}{tr(title)}</label>
        <div className="branch-marks">
          {!disabled && trial.triggers[which].map(at=>at+delay).filter(at=>at<=length).map(at=>
            <button type="button" key={at} style={{left:at/length*100+'%'}} title={time(at)}
              aria-label={tr(title)+' '+time(at)} onClick={()=>{
                seek(at);
                if(key==='cueDelay') audition();
              }}/>)}
          <i style={{left:frame/length*100+'%'}}/>
        </div>
        {key ? <div><input type="range" aria-label={tr(title)+' · '+tr('延迟')} min="0" max="30" value={delay}
          disabled={!!disabled} onChange={e=>change({[key]:Number(e.target.value)})}/>
          <output>{disabled?'—':(delay/60).toFixed(2)+'s'}</output></div> : <output>{time(frame)}</output>}
      </div>;
    })}
  </div>;
}

function Comparison({game,branch,recordings,change}) {
  const tr=useI18n();
  const [index,setIndex]=useState(()=>Math.max(0,branch.trials.findIndex(t=>t.returnFirst!=null)));
  const trial=branch.trials[index];
  const {seed,tape}=recordings[index];
  const {rule}=branch;
  const [frame,setFrame]=useState(trial.returnFirst ?? trial.first ?? 0);
  const [side,show]=useState(0);
  const focus=useRef('fxDelay');
  const presentation=game.config.presentation || {};
  const audio=useRef(null);
  useEffect(()=>()=>audio.current?.dispose(),[]);
  function audition() {
    audio.current??=createAudioRuntime();
    audio.current.unlock();
    audio.current.playSfx(rule.cue);
  }
  const [listen,setListen]=useState(false);
  const audible=!presentation.muted && rule.cue!=='silent';
  const canvases=useRef([]);
  const timeline=useRef(null);
  const [playing,setPlaying]=useState(false);
  useLayoutEffect(()=>{
    const config={...game.config,resonance:rule};
    const pair=createTimeline(game,seed,[{config},{config,beacons:trial.lit,paths:trial.paths}],recordings[index].practice);
    const actions=actionsFor(game.genre);
    for (const mask of tape) pair.record(decodeInput(actions,mask));
    timeline.current=pair;
    setPlaying(false);
    const start=side ? trial.returnFirst : trial.first;
    setFrame(start!=null ? Math.min(tape.length,start+Math.max(0,rule[focus.current] || 0)+9) : tape.length);
  },[game,rule,seed,tape,trial]);
  useLayoutEffect(()=>{
    const pair=timeline.current;
    pair.seek(frame);
    pair.draw(canvases.current.map(c=>{
      const ctx=c.getContext('2d');
      ctx.setTransform(2,0,0,2,0,0);
      return ctx;
    }),tr);
  },[frame,trial,tr]);
  useLayoutEffect(()=>{
    if (!playing) return;
    const from=timeline.current.frame;
    const start=performance.now();
    const cues=trial.triggers[side].map(t=>t+(rule.cueDelay || 0));
    let raf,last=from;
    const tick=now=>{
      const next=Math.min(tape.length,from+Math.floor((now-start)*.06));
      // Seeking and pausing stay silent. Only play events crossed this tick.
      if(listen && audible && cues.some(t=>last<t && t<=next)) audio.current?.playSfx(rule.cue);
      last=next;
      setFrame(next);
      if (next>=tape.length) setPlaying(false);
      else raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
  },[playing,tape,listen,audible,side,trial,rule]);
  const seek=n=>{setPlaying(false);setFrame(n);};
  return <>
    {recordings.length>1 && <div className="round-picker">
      {branch.trials.map((r,i)=><button key={r.seed} aria-pressed={i===index}
        onClick={()=>setIndex(i)}>{tr('第 {n} 局',{n:i+1})}</button>)}
    </div>}
    <div className="layout-side-picker">{['首访触发','模拟重访'].map((title,i)=>
      <button key={title} aria-pressed={side===i} onClick={()=>show(i)}>{tr(title)}</button>)}</div>
    <div className="replay-pair" data-side={side?'candidate':'original'}>
      {[rule.chain,rule.returnChain].map((chain,i)=>{
        const at=i ? trial.returnFirst : trial.first;
        const label=tr(i ? '模拟重访':'首访触发');
        return <article key={i}>
          <h3>{label}<b>{tr(resonanceGifts[i ? rule.returnGift : rule.gift])}</b></h3>
          <canvas ref={el=>{canvases.current[i]=el;}} width="1280" height="800" aria-label={label}/>
          <div className="gp-combo">{chain.map(key=>tr(resonanceEvents[game.genre][key])).join(' → ')}</div>
          <button disabled={at==null} aria-pressed={frame===at} onClick={()=>{show(i);seek(at);}}>
            {at==null ? tr('本局未触发') : '✦ '+time(at)+' · '+tr('关键帧')+' '+at}
          </button>
        </article>;
      })}
    </div>
    {trial.combat && <div className="branch-stats">
      <span>{tr('受击')} {trial.combat.hits.join(' → ')}</span>
      <span>{tr('击破')} {trial.combat.kills.join(' → ')}</span>
      <span>{tr('拦截弹幕')} {trial.combat.intercepted}</span>
    </div>}
    {trial.paths?.length>0 && <div className="branch-stats">
      <span>{tr('重访捷径')} · {trial.paths.join(' / ')}</span>
      {trial.crossings?.[side].map(at=><button className="btn-ghost" key={at} onClick={()=>seek(at)}>
        {tr('守卫已停驻 · +25')} · {time(at)}
      </button>)}
    </div>}
    <div className="trial-time">
      <b>{time(frame)} / {time(tape.length)}</b>
      <span>{tr('限时')} {rule.span}s</span>
      {audible && <label className="branch-listen"><input type="checkbox" checked={listen}
        onChange={e=>{
          if(e.target.checked) {audio.current??=createAudioRuntime();audio.current.unlock();}
          setListen(e.target.checked);
        }}/>{tr('回放音效')}</label>}
      <button className="btn-ghost" onClick={()=>{
        if (frame>=tape.length) setFrame(0);
        setPlaying(!playing);
      }}>{tr(playing?'暂停':frame>=tape.length?'从头回放':'继续回放')}</button>
    </div>
    <input type="range" min="0" max={tape.length} value={frame} aria-label={tr('回放帧')} onChange={e=>seek(+e.target.value)}/>
    <Timeline audition={audition} which={side} setWhich={show} trial={trial} rule={rule}
      muted={presentation.muted} reduced={presentation.reducedMotion}
      change={patch=>{focus.current=Object.keys(patch)[0];change(patch);}}
      length={tape.length} frame={frame} seek={seek}/>
  </>;
}

export default function BranchReplay({game,evolution,back,review,sessionId}) {
  const tr=useI18n();
  const {genre,config}=game;
  const {recordings,branches}=evolution;
  const [option,setOption]=useState(0);
  const [draft,edit]=useState(null);
  const [busy,wait]=useState(false);
  const [error,fail]=useState('');
  const [saved,save]=useState(readPattern);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
  const adapted=adaptPattern(saved,genre);
  const rounds=useMemo(()=>prepareRounds(genre,config,recordings),[genre,config,recordings]);
  const branch=useMemo(()=>{
    if(!draft && branches[option]) return branches[option];
    const seed=resonanceSeed(genre);
    return testBranch(genre,config,rounds,draft || {...seed,returnChain:seed.chain});
  },[draft,branches,option,genre,config,rounds]);
  const change=patch=>{edit({...branch.rule,...patch});fail('');};
  function storePattern() {
    const pattern={genre,rule:branch.rule};
    try { localStorage.setItem(slot,JSON.stringify(pattern));save(pattern); }
    catch {fail('无法在本机保存规则。');}
  }
  async function submit() {
    if(!draft && branches[option]) return review(option+1,evolution.replayId);
    wait(true);
    try {
      const {seed,tape,practice}=recordings.at(-1);
      const {result}=await api.editorAction('compare_feel',{gameId:game.id,seed,recording:{
        updatedAt:game.updatedAt,replayId:evolution.replayId,tape,practice,previous:recordings.slice(0,-1),rule:branch.rule,
      }},sessionId);
      if(!alive.current) return;
      if(!result?.ok || !result.replayId) throw new Error(result?.error || '当前回放没有验证过这个分支。');
      review(1,result.replayId);
    } catch(err) { fail(err.message);wait(false); }
  }
  return <div className="opening-replay branch-replay">
    <div className="round-picker replay-switch">
      {branches.map(({rule},i)=><button key={i} aria-pressed={!draft && option===i}
        style={{'--cue':resonanceColors[rule.color]}} disabled={busy} onClick={()=>{setOption(i);edit(null);fail('');}}>
        {String(i+1).padStart(2,'0')} · {tr(resonanceGifts[rule.gift])}
      </button>)}
    </div>
    <fieldset disabled={busy} className="branch-desk">
      <div><Comparison key={option} game={game} branch={branch} recordings={recordings} change={change}/></div>
      <div className="relay-panel branch-settings">
        <b>{tr('编排实玩规则')}</b>
        <RuleControls genre={genre} rule={branch.rule} change={change} phaseRooms={config.phaseRooms}
          muted={config.presentation?.muted} reducedMotion={config.presentation?.reducedMotion}/>
        <div className="branch-library">
          <button onClick={storePattern}>{tr(saved?.rule===branch.rule?'规则已保存':'保存规则到本机')}</button>
          <button disabled={!adapted} onClick={()=>change(adapted)}>{tr('套用上次规则')}</button>
        </div>
        {saved && !adapted && <small>{tr('当前玩法缺少这条规则所需的动作。')}</small>}
      </div>
    </fieldset>
    <div className="trial-actions">
      <span role="status" className="branch-status" data-valid={branch.valid}>
        {tr(branch.valid?'已通过首访和重访复测':branch.trials.some(t=>t.worse)?'有回放退步，请调整规则。':'本组操作未能触发首访和重访。')}
      </span>
      <button className="btn-ghost" disabled={busy} onClick={back}>{tr('返回回放')}</button>
      <button className="btn-primary" disabled={busy || !branch.valid || !review} onClick={submit}>{tr(busy?'试算中…':'生成待确认计划')}</button>
    </div>
    {error && <p role="alert">{tr(error)}</p>}
  </div>;
}
