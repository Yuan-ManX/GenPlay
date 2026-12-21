import { LanguagePicker, useI18n } from '../i18n/Language.jsx';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../services/api.js';
import GamePreview from './GamePreview.jsx';

/**
 * PlayShare - standalone playable page reached via the share link
 * (#/play/gp_xxx). Loads the published snapshot, records a play, renders the
 * game full-screen and offers like/back affordances. Visiting this route
 * requires no studio session so the link works for any recipient.
 */
export default function PlayShare({ shareCode, onExit }) {
  const tr = useI18n();
  const [state, setState] = useState({ loading: true, error: null, record: null });
  const [likes, setLikes] = useState(null);

  useEffect(() => {
    let alive = true;
    setState({ loading: true, error: null, record: null });
    api.getCommunityGame(shareCode)
      .then((res) => {
        if (!alive) return;
        const rec = res?.communityGame;
        if (!res?.ok || !rec) {
          setState({ loading: false, error: res?.error || '作品不存在或已下线', record: null });
          return;
        }
        setState({ loading: false, error: null, record: rec });
        setLikes(Number(rec.likes) || 0);
        // Fire-and-forget play counter; the detail response arrives before
        // the bump so the displayed count is the value after this visit.
        api.recordCommunityPlay(shareCode)
          .then((r) => {
            if (!alive) return;
            const plays = r?.communityGame?.plays;
            if (typeof plays === 'number') {
              setState((s) => (s.record ? { ...s, record: { ...s.record, plays } } : s));
            }
          })
          .catch(() => {});
      })
      .catch((err) => {
        if (alive) setState({ loading: false, error: err?.message || '加载失败', record: null });
      });
    return () => { alive = false; };
  }, [shareCode]);

  // Rebuild the minimal game object GamePreview expects from the published
  // snapshot: id (profile key), name, genre and the config tree. Optional
  // layers (vfx/environment/audio/meta) live inside the snapshot config when
  // the author configured them before publishing.
  const game = useMemo(() => {
    const rec = state.record;
    if (!rec) return null;
    const data = rec.data || {};
    const config = data.config || {};
    return {
      id: rec.share_code || rec.shareCode || shareCode,
      name: rec.title || '未命名作品',
      genre: (rec.genre || data.genre || 'adventure').toLowerCase(),
      config,
      scripts: data.scripts || '',
      vfx: config.vfx || data.vfx || [],
      environment: config.environment || data.environment || null,
      audio: config.audio || data.audio || null,
      meta: config.meta || data.meta || {},
    };
  }, [state.record, shareCode]);

  const handleLike = async () => {
    if (likes === null) return;
    setLikes((v) => v + 1);
    try {
      const res = await api.likeCommunityGame(shareCode);
      const next = res?.communityGame?.likes;
      if (typeof next === 'number') setLikes(next);
    } catch { /* keep optimistic value */ }
  };

  if (state.loading) {
    return <div className="playshare-page playshare-center">{tr("正在载入作品…")}</div>;
  }
  if (state.error || !game) {
    return (
      <div className="playshare-page playshare-center">
        <div className="playshare-error">
          <p>😢 {state.error || tr("作品加载失败")}</p>
          <button className="btn-primary btn-sm" onClick={onExit}>{tr("返回工作室")}</button>
        </div>
      </div>
    );
  }

  const plays = Number(state.record?.plays) || 0;
  return (
    <div className="playshare-page">
      <header className="playshare-head">
        <div className="playshare-meta">
          <h1 className="playshare-title">{game.name}</h1>
          <span className="playshare-sub">
            @{state.record?.author || 'Anonymous'} · ▶ {plays.toLocaleString(tr.locale)} · ❤ {likes ?? 0}
          </span>
        </div>
        <div className="playshare-actions">
          <LanguagePicker/>
          <button className="btn-ghost btn-sm" onClick={handleLike}>{tr("❤ 点赞")}</button>
          <button className="btn-ghost btn-sm" onClick={onExit}>{tr("← 返回工作室")}</button>
        </div>
      </header>
      <main className="playshare-stage">
        <GamePreview game={game} />
      </main>
      <footer className="playshare-foot">
        <span>{tr("由 GenPlay AI 原生创作 · 分享码")} {shareCode}</span>
      </footer>
    </div>
  );
}
