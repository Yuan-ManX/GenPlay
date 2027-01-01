import {sceneTitle} from './CampaignScope.jsx';
import { createAudioRuntime } from '../gameplay/audio.js';
import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n/Language.jsx';
import '../styles/weave.css';
import {
  drawResonanceCue, resonanceColors, resonanceEvents, resonanceFields,
} from '../gameplay/resonance.js';

const fieldNames={gift:'首次奖励',returnGift:'重访奖励',motion:'动效',color:'色彩',cue:'音效'};
const colors={amber:'琥珀',ice:'冰蓝',rose:'玫红',jade:'翡翠'};

function FeedbackPreview({rule,muted,reducedMotion}) {
  const tr=useI18n();
  const canvas=useRef(null);
  const audio=useRef(null);
  const raf=useRef(null);
  const cueTimer=useRef(null);
  function draw(frame) {
    const c=canvas.current.getContext('2d');
    c.clearRect(0,0,152,120);
    c.save();
    c.translate(76,60);
    c.scale(1.45,1.45);
    drawResonanceCue(c,rule.motion,resonanceColors[rule.color],frame);
    c.restore();
  }
  useEffect(()=>{
    draw(12);
    return ()=>{
      cancelAnimationFrame(raf.current);
      clearTimeout(cueTimer.current);
    };
  },[rule,muted,reducedMotion]);
  useEffect(()=>()=>audio.current?.dispose(),[]);
  function preview() {
    clearTimeout(cueTimer.current);
    if(!muted && rule.cue!=='silent') {
      audio.current??=createAudioRuntime();
      audio.current.unlock();
      cueTimer.current=setTimeout(()=>audio.current?.playSfx(rule.cue),(rule.cueDelay || 0)*1000/60);
    }
    if(reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    cancelAnimationFrame(raf.current);
    const start=performance.now()+(rule.fxDelay || 0)*1000/60;
    function render(time) {
      const frame=(time-start)*.06;
      if(frame>=36) {draw(12); return;}
      if(frame>=0) draw(frame);
      else canvas.current.getContext('2d').clearRect(0,0,152,120);
      raf.current=requestAnimationFrame(render);
    }
    raf.current=requestAnimationFrame(render);
  }
  return <button type="button" className="relay-cue" onClick={preview}>
    <canvas width="152" height="120" ref={canvas} aria-hidden="true"/>
    <span>▶ {tr('预览反馈')}</span>
  </button>;
}


export function FeedbackFields({rule,change,muted,reducedMotion,effectsOnly=false}) {
  const tr=useI18n();
  return (
      <div className="relay-fields">
        {Object.entries(resonanceFields).filter(([key])=>!effectsOnly || !['gift','returnGift'].includes(key)).map(([key,choices])=><label key={key}>
          {tr(fieldNames[key])} {key==='color' && <span style={{color:resonanceColors[rule.color]}}>◆</span>}
          <select value={rule[key]} onChange={e=>change({[key]:e.target.value})}>
            {Object.entries(key==='color'?colors:choices).map(([k,v])=><option key={k} value={k}>{tr(v)}</option>)}
          </select>
        </label>)}
        <FeedbackPreview rule={rule} muted={muted} reducedMotion={reducedMotion}/>
      </div>
  );
}

export function RuleControls({genre,rule,change,muted,reducedMotion,phaseRooms}) {
  const tr=useI18n();
  function sequence(key,title) {
    const chain=rule[key];
    return <>
      <div className="weave-row">
        <strong>{tr(title)}</strong>
        <button type="button" disabled={chain.length>=4} onClick={()=>change({[key]:[...chain,chain.at(-1)]})}>＋</button>
        <button type="button" disabled={chain.length===1} onClick={()=>change({[key]:chain.slice(0,-1)})}>−</button>
      </div>
      <div className="relay-sequence">
        {chain.map((event,i)=><select key={i} value={event} aria-label={tr(title)+' '+(i+1)}
          onChange={e=>change({[key]:chain.map((v,j)=>i===j?e.target.value:v)})}>
          {Object.entries(resonanceEvents[genre]).map(([value,name])=><option key={value} value={value}>{tr(name)}</option>)}
        </select>)}
      </div>
    </>;
  }
  return <>
      {sequence('chain','动作连锁')}
      {rule.returnChain ? <>
        {sequence('returnChain','重访连锁')}
        <button type="button" onClick={()=>change({returnChain:[...rule.chain]})}>{tr('复制首访动作')}</button>
      </> :
        <button type="button" onClick={()=>change({returnChain:[...rule.chain]})}>＋ {tr('重访连锁')}</button>}
      <label className="weave-row">{tr('限时')}
        <input type="range" min="1" max="8" value={rule.span} onChange={e=>change({span:Number(e.target.value)})}/>
        <b>{rule.span}s</b>
      </label>
      <FeedbackFields {...{rule,change,muted,reducedMotion}}/>
      {[rule.gift,rule.returnGift].includes('passage') && <small>{tr(genre==='shooter'?'原地开启两秒弹幕通道，仍需避开敌机。':genre==='platformer'?'储存一次额外的空中跳跃。':phaseRooms?'双相遗迹中的守卫暂停两秒。':'捷径会保留。每次到访首次穿过绿门可暂停守卫两秒。')}</small>}
      <small>{tr('连续完成指定动作。触发后冷却 1.5 秒。')}</small>
  </>;
}

export function RuleSummary({genre,rule,config}) {
  const tr=useI18n();
  return <div className="gp-rule-summary">
    {rule.scope && <span>{tr('规则范围')} · {sceneTitle(genre,config,rule.scope,tr)}</span>}
    <strong style={{color:resonanceColors[rule.color]}}>
      {rule.chain.map(key=>tr(resonanceEvents[genre][key])).join(' → ')} · {rule.span}s
    </strong>
    {rule.returnChain && <strong>{tr('重访连锁')} · {rule.returnChain.map(key=>tr(resonanceEvents[genre][key])).join(' → ')}</strong>}
    <span>{tr('首次奖励')} · {tr(resonanceFields.gift[rule.gift])}　{tr('重访奖励')} · {tr(resonanceFields.gift[rule.returnGift])}</span>
    <small>{tr(colors[rule.color])} · {tr(resonanceFields.motion[rule.motion])} · {tr(resonanceFields.cue[rule.cue])}</small>
    {['actorDelay','cameraDelay','fxDelay','cueDelay'].some(k=>rule[k]>=0) && <small>
      {[['角色',rule.actorDelay],['镜头',rule.cameraDelay],['动效',rule.fxDelay ?? 0],
        ['音效',rule.cue==='silent'? -1 : rule.cueDelay ?? 0]]
        .filter(([,delay])=>delay>=0).map(([name,delay])=>tr(name)+' +'+delay+' '+tr('帧')).join(' · ')}
    </small>}
  </div>;
}
