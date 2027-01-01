import { sceneTitle } from './CampaignScope.jsx';
import { resonanceGifts } from '../gameplay/resonance.js';
import { RuleSummary } from './RuleControls.jsx';
import { LandingEvidence } from './LandingStudio.jsx';
import { LayoutEvidence } from './RouteStudio.jsx';
import { phaseTiles } from '../gameplay/phaseGrid.js';
import { PatrolEvidence } from './RoomEditor.jsx';
import { canRehearse } from '../../../shared/design.js';
import OpeningStudy from './OpeningStudy.jsx';
import PlanRehearsal from './PlanRehearsal.jsx';
import { useI18n } from '../i18n/Language.jsx';
import DesignFields from './DesignFields.jsx';
import { useState } from 'react';
import '../styles/creation-plan.css';

const time=n=>n==null ? '—' : (n/60).toFixed(2)+'s';

function CampaignEvidence({campaign}) {
  const tr=useI18n();
  const title=scope=>campaign.phaseRooms ? '0'+scope+' · '+tr('双相遗迹') : sceneTitle(campaign.genre,undefined,scope,tr);
  const route=campaign.routes?.[campaign.scenes.map(s=>s.selected).join('')];
  return <section className="gp-campaign-summary">
    <strong>{tr(campaign.recorded?'实玩操作回放':'Agent 试跑')} · {tr('两次均触发')}</strong>
    {campaign.scenes.map(({scope,choices,selected})=>{
      const {matched,total,rule}=choices[selected];
      return <div key={scope}>
        <span>{title(scope)}</span>
        <span>{tr(resonanceGifts[rule.gift])} → {tr(resonanceGifts[rule.returnGift])}</span>
        <b>{matched}/{total}</b>
      </div>;
    })}
    {campaign.repairs && <small>{tr('合并落点')} × {campaign.repairs.length}</small>}
    {route && <small>{tr('三关试跑')} · {time(route.frames)}</small>}
    {!!campaign.preserved.length && <small>{tr('保持原样')} · {campaign.preserved.map(title).join(' / ')}</small>}
    {!!campaign.unmatched.length && <small>{tr('本局未触发')} · {campaign.unmatched.map(title).join(' / ')}</small>}
  </section>;
}

function BranchEvidence({branch}) {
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

const states = {ready:'待执行',running:'执行中',paused:'已暂停',completed:'已完成',cancelled:'已取消',stale:'版本已变化'};
const marks = {done:'已完成',running:'执行中',pending:'待执行',failed:'未完成',blocked:'请调整'};

export default function CreationPlan({ plan, sessionId, live=false, current=true, send, selectedGameId, onSelectGame }) {
  const tr = useI18n();
  const [rehearsing,setRehearsing]=useState(false);
  const [editing,setEditing] = useState(null);
  const [text,setText] = useState('');
  const done = plan.steps.filter(s=>s.status==='done').length;
  const closed = ['completed','cancelled'].includes(plan.status);
  const targetChanged = selectedGameId && plan.gameId && selectedGameId !== plan.gameId;
  const interrupted = !live && plan.steps.some(s=>s.status==='running');
  const controls = current && !live && !closed && send;
  const command = text => send(text,plan.revision);
  const title = (plan.gameName || tr('创作计划')) + ' · ' + done + '/' + plan.steps.length;
  if (!current && !closed) return <small className="gp-plan-past">{title} {tr("· 历史进度")}</small>;
  return <section className="gp-plan" aria-label={tr("创作计划")}>
    <div className="gp-plan-title">
      <strong>{title}</strong>
      <span role="status">{interrupted ? tr("待核对") : tr(states[plan.status])}</span>
    </div>
    <progress aria-label={tr("计划完成步数")} value={done} max={plan.steps.length} />
    {plan.campaign && <CampaignEvidence campaign={plan.campaign}/>}
    {plan.tileFix && <p className="gp-plan-note">{tr('已修复第 {room} 间第 {row} 行第 {column} 列，改为{tile}。',
      {...plan.tileFix,tile:tr(phaseTiles[plan.tileFix.tile])})}</p>}
    {plan.patrol && <PatrolEvidence change={plan.patrol}/>}
    {plan.branch?.repairs ? <>
      {plan.branch.repairs.map(edit=><LandingEvidence key={edit.stage+'.'+edit.platform} option={edit}/>)}
      <RuleSummary genre="platformer" rule={plan.branch.rule}/>
    </> : plan.landing && <LandingEvidence option={plan.landing}/>}
    {plan.boardStudy && editing===null && <LayoutEvidence study={plan.boardStudy} board/>}
    {plan.sprint && editing===null && <LayoutEvidence study={plan.sprint}/>}
    {plan.branch && <BranchEvidence branch={plan.branch}/>}
    {plan.opening && <OpeningStudy study={plan.opening}/>}
    <ol>
      {plan.steps.map((step,i) => <li key={i} data-state={step.status}>
        <span className="gp-plan-number">{step.status==='done' ? '✓' : i+1}</span>
        <div>
          <strong>{step.action ? tr(step.text) : step.text}</strong>
          {step.action && !plan.campaign && step.action.name!=='design_landing' && <DesignFields key={plan.revision} action={step.action} startEdit={()=>setEditing(i)}
            gameId={plan.gameId} sourceVersion={step.sourceVersion} seed={plan.steps.find(s=>s.action?.name==='play_test')?.action.params.seed ?? 42}
            canTry={controls && (editing===null || editing===i) && !interrupted && step.status==='pending' && plan.status!=='stale'}
            editing={controls && editing===i} cancel={()=>setEditing(null)} save={params=>{
              const message = tr('更新第 {step} 步参数',{step:i+1});
              send(message,plan.revision,message,{index:i,params});
            }}/>}
          {step.detail && <div className="gp-plan-note">{step.detail}</div>}
          {!step.action && controls && editing===i && <form onSubmit={e=>{
            e.preventDefault();
            if (text.trim()) command('把第 ' + (i+1) + ' 步改为' + text.trim());
          }}>
            <input autoFocus aria-label={'第 '+(i+1)+' 步内容'} value={text} maxLength={500} onChange={e=>setText(e.target.value)} />
            <button type="submit" disabled={!text.trim()}>{tr("更新")}</button>
            <button type="button" onClick={()=>setEditing(null)}>{tr("返回")}</button>
          </form>}
        </div>
        {controls && !plan.campaign && !plan.landing && !interrupted && step.status !== 'done' && editing!==i ?
          <button onClick={()=>{setEditing(i);setText(step.text);}} aria-label={tr('修改第 {step} 步',{step:i+1})}>{tr("修改")}</button>
          : <small>{plan.status==='cancelled' && step.status==='pending' ? tr("已取消") : tr(marks[step.status])}</small>}
      </li>)}
    </ol>
    {interrupted && <p>{tr("上次中断时仍有操作在执行，请先核对作品。")}</p>}
    {controls && editing===null && <div className="gp-plan-actions">
      {targetChanged ? <button onClick={()=>onSelectGame(plan.gameId)}>{tr("切回计划作品")}</button>
        : interrupted ? <button onClick={()=>command('查看计划')}>{tr("刷新进度")}</button>
        : plan.status==='stale' && plan.campaign ? <span>{tr('作品已更新，请重新编排战役。')}</span>
        : plan.status==='stale' && plan.landing ? <span>{tr('原作已更新，请取消计划并重新录制落点。')}</span>
        : plan.status==='stale' ? <button onClick={()=>command('更新计划版本')}>{tr("更新计划版本")}</button>
        : <>
          {sessionId && canRehearse(plan) && <button className="gp-try-plan" onClick={()=>setRehearsing(true)}>▷ {tr(plan.campaign?'预览战役':'试玩完整计划')}</button>}
          {rehearsing && <PlanRehearsal campaign={plan.campaign} revise={(choices,effects)=>{
              setRehearsing(false);
              const message=tr('更新战役计划');
              send(message,plan.revision,message,{choices,effects});
            }} branch={plan.branch} key={plan.revision} sessionId={sessionId} planId={plan.revision}
            adoptPatrol={({room,from,to,guard})=>{
              setRehearsing(false);
              const message=tr('采用守卫调整');
              send(message,plan.revision,message,{patrol:{room,from,to,guard}});
            }}
            adopt={study=>{
              setRehearsing(false);
              const message=tr('将开局建议加入计划');
              send(message,plan.revision,message,{opening:{param:study.param,value:study.choice.value}});
            }}
            close={()=>setRehearsing(false)} execute={()=>command('执行计划')}/>}
          <button className="gp-plan-go" onClick={()=>command(done ? '继续计划' : '执行计划')}>{done ? tr("继续计划") : tr("开始执行")}</button>
          {done+1<plan.steps.length && <button onClick={()=>command('执行下一步')}>{tr("只做下一步")}</button>}
        </>}
      <button onClick={()=>command('取消计划')}>{tr("取消计划")}</button>
    </div>}
  </section>;
}
