import { useI18n } from '../i18n/Language.jsx';
import { useRef, useState } from 'react';
import { weaveChapters, weaveEffects, weaveGates, weaveTriggers, weaveVoices } from '../gameplay/weave.js';
import { api } from '../services/api.js';
import GamePreview from './GamePreview.jsx';

function Melody({ route, note }) {
  return <svg viewBox="0 0 100 54" aria-hidden="true">
    <polyline points={route.map(([x,y]) => x + ',' + (y/2 + 2)).join(' ')}
      fill="none" stroke="currentColor" strokeWidth="1.4" />
    {route.map(([x,y],i) => <circle key={i} cx={x} cy={y/2 + 2} r={i === note ? 5 : 2.6}
      fill={i === note ? '#ffd58c' : 'currentColor'} />)}
  </svg>;
}

export default function EchoVoyage({ game, echo, sessionId, onOpen, onSaved, onBack }) {
  const tr = useI18n();
  const root = useRef(null);
  const [name,setName] = useState(() => game.name.slice(0,48) + ' · 回声航路');
  const [start,setStart] = useState({index:0, take:0});
  const [active,setActive] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const chapters = weaveChapters(echo.config);
  const {spec} = chapters[active];
  const paths = echo.checks.filter(c => c.chapter === active);
  const preview = { genre:'weave', name:'航路试演', config:echo.config, startChapter:start.index };

  async function save() {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const {result} = await api.editorAction('weave_world',{
        ...echo.config.weave, voyage:echo.config.voyage, name:name.trim(),
        brief:echo.brief, sourceId:game.id, sourceVersion:game.updatedAt,
      },sessionId);
      if (!result?.gameId) throw new Error(result?.error || '航路保存失败');
      if (root.current) onOpen(result.gameId);
      else onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return <section ref={root} aria-label={tr("回声航路试演")}>
    <p className="echo-summary">《{game.name}》 · {echo.summary}</p>
    <div className="echo-grid">
      <div>
        <GamePreview key={start.take} game={preview} onChapter={setActive} />
        <div className="echo-paths" aria-label={tr("当前章节试航结果")}>
          {paths.map(path => <span key={String(path.seekSignal)} className={path.reached ? '' : 'missed'}>
            {path.seekSignal ? tr("先碰信标") : tr("依序点亮")} → {path.reached ? path.destination || tr("归港") : tr("请手动试航")}
          </span>)}
        </div>
      </div>
      <div className="echo-score">
        <strong>{tr("选择起点，试演这一章")}</strong>
        {chapters.map(({title,gate,spec},i) => <button type="button" key={i} aria-pressed={active === i}
          onClick={() => { setActive(i); setStart(s => ({index:i,take:s.take+1})); }}>
          <Melody route={spec.route} note={echo.tracks[i].note} />
          <span><b>{tr(title)}{gate && ' · ' + weaveGates[gate]}</b>{echo.tracks[i].caption}</span>
        </button>)}
        <div className="echo-rule">
          <b>{spec.route.length} {tr("颗星 ·")} {spec.tempo} BPM · {weaveVoices[spec.voice]}</b>
          <p>{spec.rules.map(r=>weaveTriggers[r.when] + ' → ' + weaveEffects[r.then]).join('，')}</p>
          {echo.retuned && <p>{tr("首次直航没有按预期归港，已把中段星点移到信标下方并复测。")}</p>}
        </div>
        <label className="field">{tr("新草稿名称")}
          <input maxLength={60} value={name} disabled={busy} onChange={e => setName(e.target.value)} />
        </label>
        <div className="trial-actions">
          {onBack && <button className="btn-ghost" disabled={busy} onClick={onBack}>{tr("返回对比")}</button>}
          <button className="btn-primary" disabled={busy || !name.trim()} onClick={save}>
            {busy ? tr("保存中…") : tr("另存并打开航路")}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <p>{tr("试演不写入进度。另存整部作品，保留原作。")}</p>
      </div>
    </div>
  </section>;
}
