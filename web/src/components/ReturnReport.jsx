import '../styles/evidence.css';
import { useI18n } from '../i18n/Language.jsx';
import { weaveMarks, weaveSkies } from '../gameplay/weave.js';

export default function ReturnReport({rounds}) {
  const tr = useI18n();
  if (!rounds?.length) return null;
  const marks = list=>list.map(k=>tr(weaveMarks[k])).join(' · ');
  return <section className="gp-return-report" aria-live="polite">
    <strong>{tr('双局试演 · 独立进度')}</strong>
    {rounds.map((r,i)=><div key={i} style={{borderColor:weaveSkies[r.sky][3]}}>
      <span>{tr('第 {n} 局',{n:i+1})} · {tr(weaveSkies[r.sky][0])} · {tr('规则')} {r.fired}/{r.total}</span>
      {r.earned.length>0 && <span>{tr('留下印记')} · {marks(r.earned)}</span>}
      {r.unlocked.length>0 && <span>{tr('重访生效')} · {marks(r.unlocked)}</span>}
      {i===1 && !r.unlocked.length && <span>{tr('重访未触发')}</span>}
    </div>)}
  </section>;
}
