import { useLayoutEffect, useRef, useState } from 'react';
import { actionsFor, decodeInput } from '../gameplay/evolution.js';
import { createTimeline } from '../gameplay/trials.js';
import { resonanceColors, resonanceEvents, resonanceGifts } from '../gameplay/resonance.js';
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

function Comparison({game,branch,recordings}) {
  const tr=useI18n();
  const [index,setIndex]=useState(()=>branch.trials.findIndex(t=>t.returnFirst!=null));
  const trial=branch.trials[index];
  const {seed,tape}=recordings[index];
  const {rule}=branch;
  const [frame,setFrame]=useState(trial.returnFirst);
  const canvases=useRef([]);
  const timeline=useRef(null);
  const [playing,setPlaying]=useState(false);
  useLayoutEffect(()=>{
    const config={...game.config,resonance:rule};
    const pair=createTimeline(game,seed,[{config},{config,beacons:trial.lit}]);
    const actions=actionsFor(game.genre);
    for (const mask of tape) pair.record(decodeInput(actions,mask));
    timeline.current=pair;
    setPlaying(false);
    setFrame(trial.returnFirst ?? trial.first ?? tape.length);
  },[game,rule,seed,tape,trial]);
  useLayoutEffect(()=>{
    const pair=timeline.current;
    pair.seek(frame);
    pair.draw(canvases.current.map(c=>c.getContext('2d')),tr);
  },[frame,trial,tr]);
  useLayoutEffect(()=>{
    if (!playing) return;
    const from=timeline.current.frame;
    const start=performance.now();
    let raf;
    const tick=now=>{
      const next=Math.min(tape.length,from+Math.floor((now-start)*.06));
      setFrame(next);
      if (next>=tape.length) setPlaying(false);
      else raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
  },[playing,tape]);
  const seek=n=>{setPlaying(false);setFrame(n);};
  return <>
    {recordings.length>1 && <div className="round-picker">
      {branch.trials.map((r,i)=><button key={r.seed} aria-pressed={i===index} disabled={!r.lit.length}
        onClick={()=>setIndex(i)}>{tr('第 {n} 局',{n:i+1})}</button>)}
    </div>}
    <div className="replay-pair">
      {[rule.chain,rule.returnChain].map((chain,i)=>{
        const at=i ? trial.returnFirst : trial.first;
        const label=tr(i ? '模拟重访':'首访触发');
        return <article key={i}>
          <h3>{label}<b>{tr(resonanceGifts[i ? rule.returnGift : rule.gift])}</b></h3>
          <canvas ref={el=>{canvases.current[i]=el;}} width="640" height="400" aria-label={label}/>
          <div className="gp-combo">{chain.map(key=>tr(resonanceEvents[game.genre][key])).join(' → ')}</div>
          <button disabled={at==null} aria-pressed={frame===at} onClick={()=>seek(at)}>
            {at==null ? tr('本局未触发') : '✦ '+time(at)+' · '+tr('关键帧')+' '+at}
          </button>
        </article>;
      })}
    </div>
    <div className="trial-time">
      <b>{time(frame)} / {time(tape.length)}</b>
      <span>{tr('限时')} {rule.span}s</span>
      <button className="btn-ghost" onClick={()=>{
        if (frame>=tape.length) setFrame(0);
        setPlaying(!playing);
      }}>{tr(playing?'暂停':frame>=tape.length?'从头回放':'继续回放')}</button>
    </div>
    <input type="range" min="0" max={tape.length} value={frame} aria-label={tr('回放帧')} onChange={e=>seek(+e.target.value)}/>
  </>;
}

export default function BranchReplay({game,evolution,back,review}) {
  const tr=useI18n();
  const [option,setOption]=useState(0);
  const branch=evolution.branches[option];
  return <div className="opening-replay branch-replay">
    <p>{tr('同一段操作分别回放首访和重访。仅在点亮的关卡启用进阶动作。')}</p>
    <div className="round-picker replay-switch">
      {evolution.branches.map(({rule},i)=><button key={i} aria-pressed={option===i}
        style={{'--cue':resonanceColors[rule.color]}} onClick={()=>setOption(i)}>
        {String(i+1).padStart(2,'0')} · {tr(resonanceGifts[rule.gift])}
      </button>)}
    </div>
    <Comparison key={option} game={game} branch={branch} recordings={evolution.recordings}/>
    <div className="trial-actions">
      <button className="btn-ghost" onClick={back}>{tr('返回回放')}</button>
      <button className="btn-primary" disabled={!review} onClick={()=>review(option+1)}>{tr('生成待确认计划')}</button>
    </div>
  </div>;
}
