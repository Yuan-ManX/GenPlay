import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { scoutRoute } from '../../../shared/campaignRoutes.js';
import { createLane } from '../gameplay/trials.js';
import { resonanceColors, resonanceEvents, resonanceGifts, withCampaignRule } from '../gameplay/resonance.js';
import { refitNames } from '../gameplay/practice.js';
import { useI18n } from '../i18n/Language.jsx';
import { sceneTitle } from './CampaignScope.jsx';
import { FeedbackFields } from './RuleControls.jsx';
import { Replay } from './RouteStudio.jsx';
import GamePreview from './GamePreview.jsx';
import '../styles/director.css';

const time=n=>n==null?'—':(n/60).toFixed(2)+'s';

function ScenePlayer({game,before,scope,sample,view,focus}) {
  const tr=useI18n();
  const {pilot,seed,practice,lit,paths}=sample;
  const auto=pilot!==undefined;
  const at=view==='return' ? sample.returnFirst : sample.first;
  const [playing,play]=useState(false);
  const [live,take]=useState(!auto);
  const [frame,move]=useState(at ?? 0);
  const [ended,end]=useState(false);
  const canvas=useRef(null);
  const inputs=useMemo(()=>auto ? scoutRoute(game.genre,before.config,scope,seed,pilot).inputs : [],
    [auto,before,game.genre,scope,seed,pilot]);
  const variant=useMemo(()=>({
    ...(view==='before' ? before : game),trialSeed:seed,practice,
    ...(view==='return' && {beacons:lit,paths}),
  }),[view,before,game,seed,practice,lit,paths]);
  const cursor=useRef(null);
  useLayoutEffect(()=>{
    if(focus && auto && at!=null && view!=='before') {
      take(false);play(false);
      move(Math.min(inputs.length,at+focus.delay+10));
    }
  },[focus,auto,at,inputs,view]);
  useLayoutEffect(()=>{
    if(live) return;
    if(!cursor.current || frame<cursor.current.frame || cursor.current.variant!==variant) {
      cursor.current={variant,frame:0,lane:createLane(game.genre,variant,seed)};
    }
    const run=cursor.current;
    while(run.frame<frame) run.lane.step(inputs[run.frame++]);
    end(!!run.lane.state.over);
    const c=canvas.current.getContext('2d');
    c.setTransform(2,0,0,2,0,0);
    run.lane.draw(c,tr);
  },[variant,inputs,seed,game.genre,live,frame,tr]);
  useEffect(()=>{
    if(!playing) return;
    const start=performance.now(),from=frame;
    let raf;
    const tick=now=>{
      const next=Math.min(inputs.length,from+Math.floor((now-start)*.06));
      move(next);
      if(next===inputs.length) play(false);
      else raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
  },[playing,inputs]);
  function seek(n) {play(false);move(n);}
  if(live) return <>
    <GamePreview game={{...variant,trialInputs:auto ? inputs.slice(0,frame) : []}}/>
    <div className="director-transport">
      {auto && <button aria-label={tr('返回回放')} onClick={()=>take(false)}>← {tr('返回回放')}</button>}
      <small>{tr('操作后开始')} · {tr('试演不计入存档')}</small>
    </div>
  </>;
  return <>
    <canvas className="director-canvas" ref={canvas} width="1280" height="800" aria-label={tr('路线回放')}/>
    <div className="director-scrub">
      <button aria-label={tr(playing?'暂停':'继续回放')} onClick={()=>{
        if(frame===inputs.length) move(0);
        play(!playing);
      }}>{playing?'Ⅱ':'▶'}</button>
      <input aria-label={tr('回放帧')} type="range" min="0" max={inputs.length} value={frame} onChange={e=>seek(+e.target.value)}/>
      <output>{time(frame)} / {time(inputs.length)}</output>
    </div>
    <div className="director-transport">
      <button aria-label={tr('从头回放')} onClick={()=>{move(0);play(true);}}>{tr('从头回放')}</button>
      {view!=='before' && at!=null && <button className="director-mark" onClick={()=>seek(at)}>✦ {tr('首次触发')} · {time(at)}</button>}
      <button aria-label={tr('从这里接管')} disabled={ended} onClick={()=>{play(false);take(true);}}>{tr('从这里接管')} →</button>
    </div>
  </>;
}

function CueEditor({rule,change,reset,presentation={}}) {
  const tr=useI18n();
  const tracks=[['角色','actorDelay'],['镜头','cameraDelay'],['动效','fxDelay'],['音效','cueDelay']];
  return <div className="director-cues">
    <FeedbackFields rule={rule} change={change} effectsOnly muted={presentation.muted} reducedMotion={presentation.reducedMotion}/>
    {tracks.map(([label,key],i)=>{
      const optional=i<2;
      const enabled=!optional || rule[key]>=0;
      const muted=i===3 ? presentation.muted || rule.cue==='silent' : presentation.reducedMotion;
      const delay=Math.max(0,rule[key] || 0);
      return <label key={key}><span>
        {optional && <input type="checkbox" aria-label={tr(label)} checked={enabled}
          disabled={muted} onChange={e=>change({[key]:e.target.checked?0:-1})}/>}
        {tr(label)}</span>
        <input type="range" aria-label={tr(label)+' · '+tr('延迟')} min="0" max="30" value={delay}
          disabled={!enabled || muted} onChange={e=>change({[key]:+e.target.value})}/>
        <output>{enabled && !muted ? '+'+delay+' '+tr('帧') : '—'}</output>
      </label>;
    })}
    <button onClick={reset}>{tr('恢复默认演出')}</button>
  </div>;
}

export default function CampaignStudio({data,campaign,close,execute,revise}) {
  const tr=useI18n();
  const {scenes,recorded,genre}=campaign;
  const [index,select]=useState(0);
  const [view,show]=useState('first');
  const [choices,choose]=useState(()=>scenes.map(s=>s.selected));
  const [effects,setEffects]=useState(()=>scenes.map(s=>s.effect ?? {}));
  const [focus,focusCue]=useState(null);
  const [editing,edit]=useState(false);
  const changed=scenes.some((s,i)=>s.selected!==choices[i] || JSON.stringify(s.effect ?? {})!==JSON.stringify(effects[i]));
  const rules=useMemo(()=>scenes.map((s,i)=>({...s.choices[choices[i]].rule,...effects[i]})),[scenes,choices,effects]);
  function adjust(patch) {
    setEffects(effects.map((fx,i)=>i===index ? patch ? {...fx,...patch} : {} : fx));
    focusCue({delay:Math.max(0,patch?.actorDelay ?? patch?.cameraDelay ?? patch?.cueDelay ?? patch?.fxDelay ?? 0)});
    if(view==='route' || view==='before') show('first');
  }
  const scene=scenes[index];
  const [runIndex,setRun]=useState(null);
  const rule=rules[index];
  const {runs,highlight,matched,total}=scene.choices[choices[index]];
  const sample=runs[runIndex] ?? runs[highlight];
  const follow=useCallback(stage=>{
    const i=scenes.findIndex(s=>s.scope===String(stage));
    if(i>=0) {select(i);setRun(null);}
  },[scenes]);
  const {combat,practice,falls}=sample;
  const game=useMemo(()=>({...data.game,config:rules.reduce(withCampaignRule,data.game.config)}),[rules,data]);
  const route=campaign.routes?.[choices.join('')];
  const title=s=>sceneTitle(genre,game.config,s,tr);
  const line=keys=>keys.map(k=>tr(resonanceEvents[genre][k])).join(' → ');
  return <>
    <header>
      <strong>{tr('战役导演')}　/　{data.before.name}</strong>
      <small>{tr(recorded?'实玩操作回放':'Agent 试跑')} · {tr('试演不计入存档')}</small>
      <button aria-label={tr('关闭')} onClick={close}>✕</button>
    </header>
    <nav className="director-scenes" aria-label={tr('规则范围')}>
      {scenes.map((s,i)=>{
        const row=rules[i];
        return <button key={s.scope} aria-pressed={i===index} onClick={()=>{select(i);setRun(null);focusCue(null);if(view==='route') show('first');}}>
          <b>{title(s.scope)}</b>
          <span style={{color:resonanceColors[row.color]}}>✦ {tr(resonanceGifts[row.gift])}</span>
        </button>;
      })}
    </nav>
    <div className="director-grid">
      <div>
        <div className="director-modes">{[['before','改前'],['first','首次试跑'],['return','模拟重访']].map(([key,label])=>
          <button key={key} aria-pressed={view===key} disabled={key==='return' && !sample.lit.length} onClick={()=>{focusCue(null);show(key);}}>{tr(label)}</button>)}
          {route && <button aria-pressed={view==='route'} onClick={()=>show('route')}>{tr('三关试跑')} · {time(route.frames)}</button>}
        </div>
        {view==='route' && route ? <Replay key={choices.join('')} game={game} run={route} onStage={follow}/> :
          <ScenePlayer focus={focus} key={scene.scope+view+choices[index]+'-'+sample.seed} {...{view,game,sample,before:data.before,scope:scene.scope}}/>}
      </div>
      <aside>
        <div className="director-heading"><h3>{title(scene.scope)}</h3>
          <button aria-pressed={editing} onClick={()=>edit(!editing)}>{tr(editing?'返回规则':'演出编排')}</button>
        </div>
        {editing ? <CueEditor rule={rule} change={adjust} reset={()=>adjust(null)} presentation={game.config.presentation}/> : <>
        <div className="director-options">{scene.choices.map(({rule:r},i)=>
          <button key={i} aria-pressed={choices[index]===i} onClick={()=>{
            if(choices[index]!==i) {focusCue(null);setRun(null);choose(choices.map((c,j)=>j===index?i:c));show('first');}
          }}>{tr(r.gift==='bonus'?'连招挑战':'探索辅助')}</button>)}</div>
        {['chain','returnChain'].map((key,i)=><section key={key}>
          <small>{tr(i?'模拟重访':'首访触发')} · {time(i?sample.returnFirst:sample.first)}</small>
          <strong>{line(rule[key])}</strong>
          <b style={{color:resonanceColors[rule.color]}}>✦ {tr(resonanceGifts[i?rule.returnGift:rule.gift])} · {rule.span}s</b>
        </section>)}
        <div className="director-metric">
          <span>{tr('两次均触发')}</span><strong>{matched} / {total}</strong>
        </div>
        {runs.length>1 && <div className="director-runs">
          {runs.map((r,i)=><button key={r.seed} aria-pressed={sample===r}
            onClick={()=>{
              setRun(i);focusCue(null);
              if(view==='route' || (view==='return' && !r.lit.length)) show('first');
            }}>{tr(recorded?'第 {n} 局':'路线 {n}',{n:i+1})} {r.returnFirst!=null?'✓':'–'}</button>)}
        </div>}
        <small>{tr('种子')} {sample.seed}{practice?.kit?.length>0 && ' · '+practice.kit.map(i=>tr(refitNames[i])).join(' + ')}</small>
        {combat && <small>{tr('首访触发')} · {tr('受击')} {combat.hits.join(' → ')} · {tr('拦截弹幕')} {combat.intercepted}</small>}
        {falls && <small>{tr('失误次数')} · {falls.join(' → ')}</small>}
        {!!sample.paths?.length && <small>{tr('重访捷径')} · {sample.paths.join(' / ')}</small>}
        {campaign.repairs?.filter(r=>String(r.stage)===scene.scope).map(r=>
          <small key={r.platform}>{tr('落点 {n}',{n:r.platform})} · {tr({lift:'升降时机',spring:'弹簧力度',crumble:'碎裂倒计时',width:'向左延伸'}[r.mechanic])}
            {' '}{r.value ?? r.extend}{r.mechanic==='spring'?'%':r.mechanic==='width'?'px':tr('帧')}</small>)}
        {campaign.linked && <small>{tr('路线跨越多个场景，保留整组验证结果。')}</small>}
        </>}
      </aside>
    </div>
    <footer>
      <small>{tr(changed?'方案尚未写入计划。':'确认后另存一份战役，保留原作。')}</small>
      <button onClick={close}>{tr('返回计划')}</button>
      {changed ? <button className="btn-primary" onClick={()=>revise(choices,effects)}>{tr('更新战役计划')}</button> :
        <button className="btn-primary" onClick={execute}>{tr('另存分支')}</button>}
    </footer>
  </>;
}
