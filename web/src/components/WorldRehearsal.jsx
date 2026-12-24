import { useEffect, useRef, useState } from 'react';
import { rehearsalFrames } from '../../../agent/core/worldDirector.js';
import engine from '../gameplay/weave.js';
import { createAudioRuntime } from '../gameplay/audio.js';
import { useI18n } from '../i18n/Language.jsx';
import ReturnReport from './ReturnReport.jsx';

// Advance the same two-run simulation used by the Agent, at a 60 Hz clock.
export default function WorldRehearsal({draft,suspended}) {
  const tr = useI18n();
  const paused = useRef(suspended);
  const canvas = useRef(null);
  const sound = useRef(null);
  const [round,setRound] = useState(1);
  const [results,setResults] = useState(null);
  const [muted,setMuted] = useState(false);
  const [take,replay] = useState(0);
  useEffect(()=>{
    paused.current = suspended;
    sound.current?.setMuted(muted || suspended);
  },[muted,suspended]);
  useEffect(()=>{
    const ctx = canvas.current.getContext('2d');
    const stream = rehearsalFrames(draft.config,draft.dashInterval);
    const audio = sound.current = createAudioRuntime();
    audio.unlock();
    audio.setMuted(muted || suspended);
    let request, last = performance.now(), elapsed = 1;
    const tick = now=>{
      if (paused.current) { last=now;request=requestAnimationFrame(tick);return; }
      elapsed += Math.min(6,(now-last)*.06);
      last = now;
      while (elapsed>=1) {
        const {done,value} = stream.next();
        if (done) { setResults(value); return; }
        if (value.frame===1) setRound(value.memory.runs+1);
        engine.audio(value,audio);
        elapsed--;
        if (elapsed<1 || value.over) engine.render(value,ctx,tr);
        if (value.over && value.memory.runs===1) elapsed=-42;
      }
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return ()=>{cancelAnimationFrame(request);audio.dispose();sound.current=null;};
  },[draft,take]);
  return <>
    <div className="preview-head">
      <strong>GenPlay Agent · {tr('第 {n} 局',{n:round})}</strong>
      <button className="btn-ghost btn-sm" onClick={()=>{sound.current?.unlock();setMuted(!muted);}}>
        {tr(muted?'静音':'声音')}
      </button>
      <button className="btn-ghost btn-sm" onClick={()=>{setResults(null);replay(take+1);}}>{tr('重新开始')}</button>
    </div>
    <canvas width="640" height="400" className="preview-canvas" ref={canvas} aria-label={tr('双局试演 · 独立进度')}/>
    <ReturnReport rounds={results}/>
  </>;
}
