import { openingProfiles } from '../../../shared/opening.js';
import { useI18n } from '../i18n/Language.jsx';

const reasons={
  replayLoss:'候选方案让部分回放退步，保留原值。',
  replayFlat:'录制中没有更早达成目标，保留原值。',
  losses:'更快的方案增加了失败局数，保留原值。',
  validation:'复测未确认改善，保留原值。',
  unchanged:'没有稳定改善，保留原值。',
};
const seconds=frames=>frames==null ? '—' : (frames/60).toFixed(2)+'s';

function setback(base,next) {
  if (next.status==='结束' && (base.status!=='结束' || next.frame<base.frame)) return '第 {n} 帧结束';
  if (next.chains<base.chains) return '连招减少';
  if (next.score<base.score) return '得分降低';
  return '退步';
}

export default function OpeningStudy({study,replay=study.replay}) {
  const tr=useI18n();
  const {genre,base,validation,choice,original,tested,frames,reason}=study;
  const profile=openingProfiles[genre];
  if (!profile) return null;
  const excluded=replay && replay===study.replay?.excluded;
  return <section className="gp-opening" aria-label={tr('开局调优')}>
    <div><strong>{tr(profile.event)}</strong>
      <span>{tr(profile.label)} {original}{choice && !excluded && <b> → {choice.value}</b>}</span>
    </div>
    {replay && <div className="gp-replay-results">
      <strong>{tr('实玩操作回放')}</strong>
      {replay.value && (!choice || excluded) && <span>{tr('未采用')} · {tr(profile.label)} {replay.value}</span>}
      {replay.rounds.map(({base,next,outcome},i)=><div key={i} data-result={outcome}>
        <span>{tr('第 {n} 局',{n:i+1})}</span>
        <span>{seconds(base.first)}{next && ' → '+seconds(next.first)}</span>
        {outcome && <strong>{tr(outcome==='worse' ? setback(base,next) : outcome==='faster' ? '改善' : '持平',{n:next.frame})}</strong>}
      </div>)}
      <small>{tr('相同操作复算，— 表示未达成。')}</small>
    </div>}
    {excluded ? <small>{tr('实玩回放出现退步，该参数不会加入计划。')}</small> : <>
    <small>{tr('模拟 · 3 种操作策略 · 每局最多 {time} 秒 · {count} 组调参',{time:frames/60,count:tested})}</small>
    <table>
      <thead><tr><th>{tr('种子')}</th><th>{tr('中位用时')}</th><th>{tr('失败局数')}</th></tr></thead>
      <tbody>{[[base,choice?.trial],[validation,choice?.validation]].map(([start,next],i)=>
        <tr key={start.seed}>
          <th scope="row">{i ? tr('复测') : tr('初测')} {start.seed}</th>
          <td>{seconds(start.median)}{next && <b> → {seconds(next.median)}</b>}</td>
          <td>{start.losses}{next && ' → '+next.losses}</td>
        </tr>)}</tbody>
    </table>
    <small>{tr('复测操作延迟 {frames} 帧',{frames:validation.lag})}</small>
    {[base,validation].some(row=>row.median==null) && <small>{tr('— 表示少于两局达成目标')}</small>}
    {!choice && <small>{tr(reasons[reason] || reasons.unchanged)}</small>}
    </>}
  </section>;
}
