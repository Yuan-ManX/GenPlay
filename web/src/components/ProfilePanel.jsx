import { useI18n } from '../i18n/Language.jsx';
import { useEffect, useState } from 'react';
import { api } from '../services/api.js';

/**
 * ProfilePanel - surfaces the cross-session user profile that the artifact
 * memory learns from tool usage (favorite genres, themes, difficulty), plus a
 * long-term memory recall search box wrapping the recall_memory tool.
 */
export default function ProfilePanel({ flash }) {
  const tr = useI18n();
  const [prefs, setPrefs] = useState(null);
  const [summary, setSummary] = useState('');
  const [query, setQuery] = useState('');
  const [recall, setRecall] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const data = await api.getPreferences();
        setPrefs(data.preferences || null);
        setSummary(data.summary || '');
      } catch (e) { /* profile unavailable */ }
    })();
  }, []);

  const search = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.recallMemory(query.trim());
      setRecall(res);
    } catch (e) {
      flash?.(tr("记忆检索失败：{message}", { message: e.message }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="tab-section profile-panel">
      <h4 className="tab-h">{tr("🧠 创作画像")}</h4>
      {summary ? <p className="hub-sub">{summary}</p> : <p className="hub-sub">{tr("随着创作进行，Agent 会跨会话学习你的类型、风格与难度偏好。")}</p>}
      {prefs && (
        <div className="profile-grid">
          <div className="profile-cell">
            <div className="profile-cell-num">{prefs.totalGames || 0}</div>
            <div className="profile-cell-label">{tr("累计创作")}</div>
          </div>
          <div className="profile-cell">
            <div className="profile-cell-num">{prefs.totalSessions || 0}</div>
            <div className="profile-cell-label">{tr("会话数")}</div>
          </div>
          <div className="profile-cell">
            <div className="profile-cell-num">{(prefs.favoriteGenres || []).slice(0, 3).join(' / ') || '—'}</div>
            <div className="profile-cell-label">{tr("喜爱类型")}</div>
          </div>
          <div className="profile-cell">
            <div className="profile-cell-num">{prefs.preferredDifficulty || '—'}</div>
            <div className="profile-cell-label">{tr("难度倾向")}</div>
          </div>
        </div>
      )}
      {prefs?.styleKeywords?.length > 0 && (
        <div className="profile-keywords">
          {prefs.styleKeywords.map((k, i) => <span key={i} className="crew-tag">🏷️ {k}</span>)}
        </div>
      )}

      <h4 className="tab-h" style={{ marginTop: 18 }}>{tr("🔍 长期记忆召回")}</h4>
      <div className="profile-recall-row">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') search(); }}
          placeholder={tr("关键词，例如：太空 / 像素 / 上周做的射击游戏")}
        />
        <button className="btn-primary" onClick={search} disabled={busy}>
          {busy ? tr("检索中…") : tr("检索")}
        </button>
      </div>
      {recall && (
        <div className="profile-recall-result fade-in-slide">
          <p className="hub-sub">{recall.summary}</p>
          {(recall.games || []).map((g) => (
            <div key={g.id} className="profile-recall-item">
              <span className="profile-recall-kind">{tr("🎮 游戏")}</span>
              <strong>{g.name}</strong>
              <span className="profile-recall-meta">{g.genre} · {g.status || 'draft'}</span>
            </div>
          ))}
          {(recall.conversations || []).map((c, i) => (
            <div key={i} className="profile-recall-item">
              <span className="profile-recall-kind">{tr("💬 对话")}</span>
              <span>{String(c.text || c.content || '').slice(0, 90)}</span>
            </div>
          ))}
          {(recall.assets || []).map((a, i) => (
            <div key={i} className="profile-recall-item">
              <span className="profile-recall-kind">{tr("🎨 资产")}</span>
              <span>{a.name || a.key || JSON.stringify(a).slice(0, 60)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
