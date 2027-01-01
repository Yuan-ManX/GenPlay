import { useMemo, useState } from 'react';
import { landingConfig } from '../../../shared/landing.js';
import { useI18n } from '../i18n/Language.jsx';
import { mountainNames } from '../gameplay/practice.js';
import { Replay } from './RouteStudio.jsx';
import '../styles/landing.css';

const names={width:'向左延伸',lift:'升降时机',spring:'弹簧力度',crumble:'碎裂倒计时'};
const targetKey=o=>[o.stage,o.platform,o.mechanic].join('/');
const size=o=>o.value ?? o.extend;
function amount(o,tr) {
  if(o.mechanic==='spring') return o.value+'%';
  if(o.value!=null) return (o.mechanic==='lift' && o.value>0?'+':'')+o.value+' '+tr('帧');
  return '+'+o.added+'px';
}

function Diagram({option:o}) {
  const curve=phase=>Array.from({length:40},(_,i)=>(i?'L':'M')+(i*2+1)+' '+(16+10*Math.sin((i*4+phase)*.035))).join(' ');
  return <svg width="80" height="32" viewBox="0 0 80 32" aria-hidden="true">
    {o.mechanic==='lift' ? <>
      <path d={curve(o.previous)} stroke="#91a8ba" strokeDasharray="3 3" fill="none"/>
      <path d={curve(o.value)} stroke="#68efdb" strokeWidth="2" fill="none"/>
    </> : o.mechanic==='crumble' ? <>
      <rect x="1" y="8" width={o.previous*.8} height="5" rx="2" fill="#91a8ba"/>
      <rect x="1" y="19" width={o.value*.8} height="5" rx="2" fill="#ffbd56"/>
    </> : o.mechanic==='spring' ? <>
      {[o.previous,o.value].map((power,i)=><path key={power} d={'M3 29 Q34 '+(45-power*.4)+' '+power*.5+' 25'}
        fill="none" stroke={i?'#ffac61':'#91a8ba'} strokeDasharray={i?undefined:'3 3'} strokeWidth="2"/>)}
    </> : <>
      <path d="M2 21h15v6H2z M50 12h28v7H50z" fill="#8aa4af"/>
      <path d="M9 20 Q24 -8 43 10" stroke="#ffcd89" fill="none" strokeDasharray="3 3"/>
      <rect x={50-o.added*.34} y="12" width={o.added*.34} height="7" fill="#ff832c"/>
      <circle cx="43" cy="9" r="3" fill="#ffce82"/>
    </>}
  </svg>;
}

export function LandingEvidence({option,index}) {
  const tr=useI18n();
  const trial=option.trials[index] ?? option.trials.find(t=>t.rescued);
  return <div className="landing-evidence">
    <strong>{tr(mountainNames[(option.stage || 1)-1])} · {tr('落点 {n}',{n:option.platform})} · {tr(names[option.mechanic || 'width'])} {option.value!=null && amount({...option,value:option.previous},tr)+' → '}{amount(option,tr)} {option.addFlag && ' · '+tr('检查点')}</strong>
    {trial.rescued && <span>{tr('落点余量')} {trial.short!=null && <><s>−{trial.short}px</s> → </>}<b>+{trial.margin}px</b></span>}
    <span>{tr('失误次数')} {trial.before.falls} → <b>{trial.after.falls}</b></span>
    <span>{tr('得分')} {trial.before.score} → <b>{trial.after.score}</b></span>
    <span>{tr('三关无伤通过')} · {(option.frames/60).toFixed(2)}s</span>
  </div>;
}

// Align both annotations to world coordinates, even after the cameras diverge.
function markLedge(ctx,state,side,at,option,trial) {
  if(!trial.rescued || at<trial.takeoff || at>=trial.fall || state.level!==option.stage) return;
  const tile=state.platforms[option.platform];
  if(!option.added) {
    ctx.save();
    ctx.translate(tile.x-state.camX,tile.y);
    ctx.strokeStyle=side?'#80ffe2':'#ffdeb1';
    ctx.lineWidth=2;
    ctx.setLineDash([5,4]);
    ctx.strokeRect(-4,-6,tile.w+8,19);
    ctx.restore();
    return;
  }
  const edge=tile.x-state.camX+(side?option.added:0);
  const left=edge-option.added;
  ctx.save();
  ctx.translate(0,tile.y);
  ctx.strokeStyle=side?'#88ffdf':'#ffdeb1';
  ctx.lineWidth=2;
  ctx.setLineDash([4,4]);
  ctx.strokeRect(left,0,option.added,14);
  ctx.setLineDash([]);
  ctx.strokeStyle='#142037';
  ctx.fillStyle=side?'#9affdd':'#ffe7c6';
  ctx.beginPath();
  ctx.moveTo(left-5,22);ctx.lineTo(left,16);ctx.lineTo(left+5,22);ctx.lineTo(left,28);
  ctx.closePath();ctx.fill();ctx.stroke();
  ctx.restore();
}

export function RepairPicker({landings,selected,change}) {
  const tr=useI18n();
  const groups={};
  for(const edit of landings) (groups[edit.stage+'.'+edit.platform] ??= []).push(edit);
  return <div className="repair-picker">
    <strong>{tr('合并落点')} <span>{selected.length} / 3</span></strong>
    {Object.entries(groups).sort(([a],[b])=>Number(a)-Number(b)).map(([key,options])=>{
      const {stage,platform}=options[0];
      const chosen=selected.find(i=>options.includes(landings[i]));
      return <label key={key}>
        <span>{tr(mountainNames[stage-1])} · {tr('落点 {n}',{n:platform})}</span>
        <select value={chosen ?? ''} disabled={chosen==null && selected.length>=3} onChange={e=>{
          const next=selected.filter(i=>i!==chosen);
          if(e.target.value) next.push(Number(e.target.value));
          change(next);
        }}>
          <option value="">{tr('保持原样')}</option>
          {options.map(o=><option key={landings.indexOf(o)} value={landings.indexOf(o)}>
            {tr(names[o.mechanic])} {amount(o,tr)}{o.addFlag?' + '+tr('检查点'):''}
          </option>)}
        </select>
      </label>;
    })}
  </div>;
}

export function LandingComparison({game,evolution,review,back,compose,initial=0}) {
  const tr=useI18n();
  const {landings,recordings}=evolution;
  const [choice,select]=useState(initial);
  const option=landings[choice];
  const [index,choose]=useState(()=>option.trials.findIndex(t=>t.rescued));
  const trial=option.trials[index];
  const candidate=useMemo(()=>({...game,config:landingConfig(game.config,option)}),[game,option]);
  const recording=useMemo(()=>({...recordings[index],before:game.config}),[game,index,recordings]);
  const targets=landings.filter((o,i)=>landings.findIndex(v=>targetKey(o)===targetKey(v))===i);
  const group=landings.filter(o=>targetKey(o)===targetKey(option));
  const alternatives=group.filter((o,i)=>group.findIndex(v=>size(o)===size(v))===i);
  const twin=group.find(o=>size(o)===size(option) && o.addFlag!==option.addFlag);
  function pick(next) {
    if(next.platform!==option.platform || next.stage!==option.stage || (trial.rescued && !next.trials[index].rescued)) {
      choose(next.trials.findIndex(t=>t.rescued));
    }
    select(landings.indexOf(next));
  }
  return <div className="opening-replay sprint-comparison landing-editor">
    {targets.length>1 && <div className="round-picker">{targets.map(o=>
      <button key={targetKey(o)} aria-pressed={targetKey(o)===targetKey(option)} onClick={()=>pick(o)}>
        {tr(mountainNames[o.stage-1])} · {o.platform} · {tr(names[o.mechanic])}
      </button>)}</div>}
    <div className="landing-tools">
      <div><b>{tr(names[option.mechanic])}</b><small>{tr('其他平台、宝石与物理参数已锁定')}</small></div>
      {alternatives.map(o=><button type="button" key={size(o)} aria-pressed={size(option)===size(o)}
        onClick={()=>pick(group.find(v=>size(v)===size(o) && v.addFlag===option.addFlag) || o)}>
        <Diagram option={o}/>{amount(o,tr)}</button>)}
      {(twin || option.addFlag) && <label><input type="checkbox" disabled={!twin} checked={option.addFlag} onChange={()=>pick(twin)}/>{tr('增加检查点')}</label>}
    </div>
    <LandingEvidence option={option} index={index}/>
    {recordings.length>1 && <div className="round-picker">{recordings.map((r,i)=>
      <button key={r.seed} aria-pressed={index===i} onClick={()=>choose(i)}>{tr('第 {n} 局',{n:i+1})}</button>)}</div>}
    <Replay key={option.stage+'-'+option.platform+'-'+index} game={candidate} recording={recording} mark={trial}
      overlay={(...args)=>markLedge(...args,option,trial)}/>
    <div className="trial-actions">
      <button className="btn-ghost" onClick={back}>{tr('返回回放')}</button>
      {compose && <button className="btn-ghost" onClick={()=>compose(choice)}>{tr('加入实玩分支')} →</button>}
      <button className="btn-primary" disabled={!review} onClick={()=>review(choice)}>{tr('生成待确认计划')}</button>
    </div>
  </div>;
}
