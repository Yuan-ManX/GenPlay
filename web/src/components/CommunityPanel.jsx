import { useI18n } from '../i18n/Language.jsx';
import { useEffect, useState } from 'react';
import { api } from '../services/api.js';

/**
 * CommunityPanel - Live community gallery for the studio explore tab.
 * Loads published works from the backend, supports like / play / comment and
 * share-code copying. When the backend has no published works yet it falls
 * back to the showcase cards passed by the parent so the tab is never empty.
 */

const GENRE_ICON = {
  shooter: '🚀', rpg: '⚔️', platformer: '🕹️', adventure: '🌲', racing: '🏎️',
  puzzle: '🧩', tower: '🏰', snake: '🐍', breakout: '🧱', maze: '🌀',
  rhythm: '🎵', roguelike: '🃏', deckbuilder: '🎴', metroidvania: '🗺️',
  idle: '⏱️', sandbox: '🏖️', visual_novel: '📖', auto_battler: '🤖',
  simulation: '🧪', battle: '🥊',
};

function normalize(row, index) {
  const real = Boolean(row.shareCode);
  const genre = row.genre || 'adventure';
  return {
    key: row.shareCode || row.id || `card_${index}`,
    code: row.shareCode || null,
    name: row.title || row.name || '未命名作品',
    author: row.author || 'Anonymous',
    genre,
    plays: Number(row.plays) || 0,
    likes: Number(row.likes) || 0,
    icon: row.icon || GENRE_ICON[genre] || '🎮',
    real,
    badge: row.badge || '',
  };
}

export default function CommunityPanel({ exploreFilter = 'all', fallback = [], onPick }) {
  const tr = useI18n();
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [openCode, setOpenCode] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const params = { sort: 'popular', limit: 24 };
    if (exploreFilter !== 'all') params.genre = exploreFilter;
    api.listCommunity(params)
      .then((data) => {
        if (!alive) return;
        const live = (data?.results || []).map(normalize);
        setOffline(false);
        setCards(live.length ? live : fallback
          .filter((g) => exploreFilter === 'all' || g.genre === exploreFilter)
          .map(normalize));
      })
      .catch(() => {
        if (!alive) return;
        setOffline(true);
        setCards(fallback
          .filter((g) => exploreFilter === 'all' || g.genre === exploreFilter)
          .map(normalize));
      })
      .finally(() => { if (alive) setLoading(false); });
    setOpenCode(null);
    setComments([]);
    setCommentText('');
    return () => { alive = false; };
  }, [exploreFilter]);

  const patchCard = (key, patch) => {
    setCards((prev) => prev.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  };

  const handleLike = async (card) => {
    if (!card.real) return;
    patchCard(card.key, { likes: card.likes + 1 });
    try {
      const res = await api.likeCommunityGame(card.code);
      const likes = res?.communityGame?.likes;
      if (typeof likes === 'number') patchCard(card.key, { likes });
    } catch {
      patchCard(card.key, { likes: card.likes });
    }
  };

  const handlePlay = async (card) => {
    if (card.real) {
      try {
        const res = await api.recordCommunityPlay(card.code);
        const plays = res?.communityGame?.plays;
        if (typeof plays === 'number') patchCard(card.key, { plays });
      } catch { /* keep local count */ }
      // Real works open their share page so the play happens on the same
      // route a recipient of the share link would use.
      window.open(`${window.location.origin}/#/play/${card.code}`, '_blank', 'noopener');
      return;
    }
    if (onPick) onPick(card);
  };

  const toggleComments = async (card) => {
    if (openCode === card.key) { setOpenCode(null); return; }
    setOpenCode(card.key);
    setComments([]);
    setCommentText('');
    if (!card.real) return;
    try {
      const res = await api.listCommunityComments(card.code, 50);
      setComments(res?.comments || []);
    } catch {
      setComments([]);
    }
  };

  const submitComment = async (card) => {
    const text = commentText.trim();
    if (!text || !card.real || commentBusy) return;
    setCommentBusy(true);
    try {
      const res = await api.addCommunityComment(card.code, { author: '我', text });
      setComments(res?.comments || []);
      setCommentText('');
    } catch { /* keep draft on failure */ }
    setCommentBusy(false);
  };

  const shareUrl = (card) => `${window.location.origin}/#/play/${card.code}`;

  const copyCode = (card) => {
    if (!card.code) return;
    const text = shareUrl(card);
    // Synchronous fallback first so the UI feedback never waits on a
    // clipboard permission prompt that may never resolve.
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    } catch { /* the code stays visible for manual copy */ }
    // Async clipboard as a best-effort upgrade; fire-and-forget.
    try {
      navigator.clipboard?.writeText(text).catch(() => {});
    } catch { /* ignore */ }
    setCopiedCode(card.code);
    setTimeout(() => setCopiedCode(null), 1600);
  };

  if (loading) {
    return <div className="community-panel community-empty">{tr("正在载入社区作品…")}</div>;
  }

  return (
    <div className="community-panel">
      {offline && <div className="community-empty">{tr("后端暂未连接，显示精选示例作品。")}</div>}
      <div className="explore-grid">
        {cards.map((card) => (
          <div key={card.key} className="explore-card community-card">
            <div className="explore-cover" onClick={() => handlePlay(card)}>
              <span>{card.icon}</span>
              {card.badge && <span className="explore-cover-badge">{card.badge}</span>}
            </div>
            <div className="explore-body">
              <div className="explore-title" onClick={() => handlePlay(card)}>{card.name}</div>
              <div className="explore-author">@{card.author}</div>
              <div className="explore-stats">
                <span>▶ {card.plays.toLocaleString(tr.locale)}</span>
                <span>❤ {card.likes}</span>
                <span style={{ marginLeft: 'auto' }}>{card.genre}</span>
              </div>
              <div className="community-actions">
                <button className="btn-ghost btn-sm" onClick={() => handlePlay(card)}>{tr("试玩")}</button>
                <button className="btn-ghost btn-sm" onClick={() => handleLike(card)} disabled={!card.real}>{tr("❤ 赞")}</button>
                <button className="btn-ghost btn-sm" onClick={() => toggleComments(card)}>{tr("💬 评论")}</button>
                {card.code && (
                  <button className="btn-ghost btn-sm" title={tr("点击复制分享码")} onClick={() => copyCode(card)}>
                    {copiedCode === card.code ? tr("✓ 已复制") : `🔗 ${card.code}`}
                  </button>
                )}
              </div>
              {openCode === card.key && (
                <div className="community-comments">
                  {!card.real && <div className="community-empty">{tr("发布作品后可评论。")}</div>}
                  {card.real && comments.length === 0 && <div className="community-empty">{tr("还没有评论，来写第一条吧。")}</div>}
                  {card.real && comments.map((c) => (
                    <div key={c.id} className="community-comment-item">
                      <span className="community-comment-author">@{c.author}</span>
                      <span className="community-comment-text">{c.text}</span>
                    </div>
                  ))}
                  {card.real && (
                    <div className="community-comment-form">
                      <input
                        className="community-comment-input"
                        value={commentText}
                        placeholder={tr("写下你的评价…")}
                        onChange={(e) => setCommentText(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') submitComment(card); }}
                      />
                      <button className="btn-primary btn-sm" disabled={commentBusy} onClick={() => submitComment(card)}>
                        {tr("发布")}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      {!cards.length && <div className="community-empty">{tr("该分类下还没有作品。")}</div>}
    </div>
  );
}
