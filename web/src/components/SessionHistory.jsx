import { useI18n } from '../i18n/Language.jsx';
import { useState, useEffect, useCallback, useRef } from 'react';
import { toolLabel } from '../../../shared/genplay.js';
import {Icon} from './Icons.jsx';
import { api } from '../services/api.js';

/**
 * SessionHistory - browsable list of past Agent conversations.
 * Renders a collapsible panel inside the ChatPanel header area.
 * Each entry shows a preview of the last user message, message count,
 * tool intents used, and a relative timestamp. Clicking loads the
 * session so the user can continue a prior conversation.
 */
export default function SessionHistory({ disabled, currentSessionId, onLoadSession, onDeleteSession }) {
  const tr = useI18n();
  const [sessions, setSessions] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const root=useRef(null);
  useEffect(()=>{
    if(!open) return;
    const outside=e=>{if(!root.current?.contains(e.target))setOpen(false);};
    const key=e=>{if(e.key==='Escape')setOpen(false);};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[open]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listSessions();
      setSessions(data.sessions || []);
    } catch (err) {
      console.error('Failed to load sessions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) refresh();
  }, [open, currentSessionId]);

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    try {
      await api.deleteSession(id);
      setSessions((s) => s.filter((x) => x.id !== id));
      if (onDeleteSession) onDeleteSession(id);
    } catch (err) {
      console.error('Failed to delete session');
    }
  };

  const formatTime = (iso) => {
    const d = new Date(iso);
    const relative = new Intl.RelativeTimeFormat(tr.locale, { numeric:'always' });
    const now = new Date();
    const diffMs = now - d;
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return tr('刚刚');
    if (diffMin < 60) return relative.format(-diffMin,'minute');
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return relative.format(-diffHr,'hour');
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) return relative.format(-diffDay,'day');
    return d.toLocaleDateString(tr.locale, { month: 'short', day: 'numeric' });
  };

  return (
    <div ref={root} className={`session-history ${open ? 'open' : ''}`}>
      <button
        className="gp-icon-btn" aria-expanded={open} disabled={disabled} aria-label={tr("历史会话")}
        onClick={() => setOpen((v) => !v)}
        title={tr("历史会话")}
      >
        <Icon name="history" size={21}/>
      </button>

      {open && (
        <div className="session-history-panel warm-panel">
          <div className="session-history-head">
            <span className="sh-title">{tr("历史会话")}</span>
            <button className="sh-refresh" onClick={refresh} title={tr("刷新")}>
              {loading ? '...' : '↻'}
            </button>
          </div>
          <div className="session-history-list">
            {sessions.length === 0 && !loading && (
              <div className="sh-empty">{tr("暂无历史会话")}</div>
            )}
            {sessions.map((s) => (
              <div
                key={s.id}
                className={`session-item ${s.id === currentSessionId ? 'active' : ''}`}
                onClick={() => { setOpen(false); onLoadSession?.(s.id); }}
              >
                <div className="session-item-main" role="button" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.click();}}>
                  <div className="session-preview">
                    {s.planProgress || s.lastUserPreview || tr("(空会话)")}
                  </div>
                  <div className="session-meta">
                    <span className="session-time">{formatTime(s.updatedAt)}</span>
                    <span className="session-count">{s.messageCount} {tr("条")}</span>
                    {s.intents?.length > 0 && (
                      <span className="session-intents">{s.intents.slice(0, 3).map(key=>tr(toolLabel(key))).join(' · ')}</span>
                    )}
                  </div>
                </div>
                <button
                  className="session-delete"
                  onClick={(e) => handleDelete(e, s.id)}
                  title={tr("删除会话")}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
