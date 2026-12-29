import { RoomEvidence } from './RoomEditor.jsx';
import { MotionEvidence } from './MotionEditor.jsx';
import { resonanceEvents } from '../gameplay/resonance.js';
import { useI18n } from '../i18n/Language.jsx';
import { useState } from 'react';
import ReturnReport from './ReturnReport.jsx';
import { weaveTriggers, weaveEffects, weaveMarks } from '../gameplay/weave.js';
import { api } from '../services/api.js';
import '../styles/evidence.css';

function Run({ label, run }) {
  const tr = useI18n();
  return <tr>
    <th scope="row">{tr(label)}</th>
    <td>{run.score}</td><td>{run.firstScoreFrame == null ? '—' : run.firstScoreFrame + ' ' + tr('帧')}</td>
    <td>{run.frames} {tr("帧")}</td><td>{tr(run.status)}</td>
  </tr>;
}

function RuleHits({rows}) {
  const tr = useI18n();
  if (!rows?.length) return null;
  return <details className="gp-rule-hits" open>
    <summary>{tr('固定输入触发规则')} · {rows.filter(r=>r.hits).length}/{rows.length}</summary>
    {rows.map(({when,then,every,hits,firstFrame,after,requires},i)=><div key={i}>
      <span>{requires && tr(weaveMarks[requires])+' · '}{after && tr(weaveTriggers[after])+' → '}{tr(weaveTriggers[when])}{every>1 && ' × '+every} → {tr(weaveEffects[then])}</span>
      {hits ? <strong>{tr('触发 {hits} 次，首次在第 {frame} 帧',{hits,frame:firstFrame})}</strong>
        : <span className="gp-rule-idle">{tr('本局未触发')}</span>}
    </div>)}
  </details>;
}

export default function PlayEvidence({ check, onPlanChange }) {
  const tr = useI18n();
  const [attempt,setAttempt] = useState(null);
  const { pending, repeat, error } = attempt?.check === check ? attempt : {};
  const trial=check.resonance;
  const option=trial?.alternative;
  const { name,before,after,issues,seed,duration,routes } = check;
  async function replay() {
    const request = { check, pending:true };
    setAttempt(request);
    const finish = data => setAttempt(current => current === request ? { check, ...data } : current);
    try {
      const {result} = await api.editorAction('play_test',{gameId:check.id,seed,duration});
      if (!result?.frames) throw new Error(result?.error || '复测未完成');
      finish({ repeat:result });
    } catch (err) {
      finish({ error:err.message });
    }
  }
  if (!after) return <p className="issues">《{name}{tr("》未取得试玩结果")}</p>;
  return <section className="play-evidence" aria-label={tr("引擎试玩对比")}>
    <header><strong>{name}</strong><span>{issues.length ? tr("需复核") : tr("引擎试玩")} · {duration} {tr("秒")}</span></header>
    <table>
      <thead><tr><th>{tr("版本")}</th><th>{tr("得分")}</th><th>{tr("首次得分")}</th><th>{tr("持续")}</th><th>{tr("结果")}</th></tr></thead>
      <tbody>
        {before && <Run label={tr("改前")} run={before} />}
        <Run label={before ? tr("改后") : tr("本轮")} run={after} />
        {repeat && <Run label={tr("复测")} run={repeat} />}
      </tbody>
    </table>
    {check.resonance && <p>{tr('动作连锁')} · {tr('固定输入触发规则')} × {check.resonance.hits} · {tr('独立试跑')} {check.resonance.matched}/3 {check.resonance.returnMatched!=null && <>· {tr('模拟重访')} {check.resonance.returnMatched}/3</>}</p>}
    {option && !repeat && <div className="gp-route-option">
      <strong>{option.chain.map(key=>tr(resonanceEvents[trial.genre]?.[key] || key)).join(' → ')} · {option.span}s</strong>
      <span>{tr('试跑触发')} {trial.matched}/3 → {option.matched}/3</span>
      {onPlanChange && <button type="button" onClick={onPlanChange}>{tr('预览建议分支')}</button>}
    </div>}
    <RoomEvidence guide={check.guide}/>
    <MotionEvidence report={check.companion}/>
    <RuleHits rows={check.ruleHits}/>
    <ReturnReport rounds={check.returnTrial}/>
    {routes && <p>{tr("航路试演 ·")} {routes.reached}/{routes.total} {tr("次按预期归港")}</p>}
    <footer>{tr("固定输入 · 种子")} {seed}
      <button type="button" disabled={pending} onClick={replay}>{pending ? tr("复测中…") : tr("复测当前保存版")}</button>
    </footer>
    <div aria-live="polite">
      {error && <p>{error}</p>}
      {repeat?.resonance && <p>{tr('复测')} · {tr('固定输入触发规则')} × {repeat.resonance.hits} · {tr('独立试跑')} {repeat.resonance.matched}/3 {repeat.resonance.returnMatched!=null && <>· {tr('模拟重访')} {repeat.resonance.returnMatched}/3</>}</p>}
      <RoomEvidence guide={repeat?.guide}/>
      <MotionEvidence report={repeat?.companion}/>
      <RuleHits rows={repeat?.ruleHits}/>
      <ReturnReport rounds={repeat?.returnTrial}/>
      {repeat && <p>{repeat.issues?.length ? repeat.issues.join('，') : tr("本次复测未发现运行异常")}</p>}
    </div>
  </section>;
}
