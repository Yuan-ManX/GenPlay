import { lazy, Suspense, useState, useEffect } from 'react';
import { api } from './services/api.js';
import events from './services/events.js';
import CreatorHome from './components/CreatorHome.jsx';
import Topbar from './components/Topbar.jsx';
import ChatPanel from './components/ChatPanel.jsx';
import StudioPanel from './components/StudioPanel.jsx';
import CommandPalette from './components/CommandPalette.jsx';
import PlayShare from './components/PlayShare.jsx';
import './styles/global.css';
import './styles/studio.css';

const TrialStudio=lazy(()=>import('./components/TrialStudio.jsx'));

// Parse "#/play/gp_xxx" share links into a share code.
function readShareRoute() {
  const m = (window.location.hash || '').match(/^#\/play\/(gp_[a-z0-9]+)/i);
  return m ? m[1] : null;
}

export default function App() {
  const [page,setPage] = useState('home');
  const [request,setRequest] = useState(null);
  const [busy,setBusy] = useState(false);
  const [narrow,setNarrow] = useState(()=>matchMedia('(max-width: 850px)').matches);
  useEffect(()=>{
    const media=matchMedia('(max-width: 850px)');
    const change=()=>setNarrow(media.matches);
    media.addEventListener('change',change);
    return ()=>media.removeEventListener('change',change);
  },[]);
  const [layout, setLayout] = useState('split'); // 'chat' | 'studio' | 'split'
  const [sessionId, setSessionId] = useState(null);
  const [selectedGameId, setSelectedGameId] = useState(null);
  const [games, setGames] = useState([]);
  const [rehearsing,setRehearsing]=useState(false);
  const [trial, setTrial] = useState(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shareCode, setShareCode] = useState(readShareRoute);

  // Hash routing: share links render the standalone play page instead of
  // the studio; clearing the hash returns to the studio without a reload.
  useEffect(() => {
    const onHash = () => {
      const code = readShareRoute();
      if (code) {
        setRequest(null);
        setBusy(false);
        setTrial(null);
        setPaletteOpen(false);
      }
      setShareCode(code);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const exitShare = () => {
    window.location.hash = '';
    setShareCode(null);
  };

  const refreshGames = async () => {
    try {
      const data = await api.listGames();
      setGames(data.games || []);
    } catch (err) {
      console.error('加载游戏失败');
    }
  };

  const view = narrow && layout==='split' ? (selectedGameId?'studio':'chat') : layout;
  function launch(input) {
    if (busy) return;
    setRequest(input);
    setSessionId(input.sid || null);
    setSelectedGameId(null);
    setPage('work');
    setLayout(input.manual && narrow ? 'studio' : 'split');
  }
  function openGame(id) {
    if (!id || busy) return;
    if (id !== selectedGameId) {
      setRequest({});
      setSessionId(null);
    }
    setSelectedGameId(id);
    setPage('work');
    setLayout('split');
    refreshGames();
  }
  function go(next) {
    if(next==='work' && !request) setRequest(sessionId ? {sid:sessionId} : {});
    setPage(next);
  }
  useEffect(() => { refreshGames(); }, []);

  // Cross-component side-effects: Agent -> library and studio live sync
  useEffect(() => {
    const offs = [];
    offs.push(events.on('chat:send',({showPlan})=>{if(showPlan) setLayout(narrow ? 'chat' : 'split');}));
    offs.push(events.on('studio:trial', setTrial));
    offs.push(events.on('studio:rehearsing',setRehearsing));
    offs.push(events.on('sidebar:refresh-list', () => refreshGames()));
    offs.push(events.on('studio:select-game', ({ gameId }) => {
      if (!gameId) return;
      setSelectedGameId(gameId);
      setLayout((l) => (l === 'chat' ? 'split' : l));
      refreshGames();
    }));
    offs.push(events.on('studio:refresh-game', ({ gameId }) => {
      if (gameId) setSelectedGameId(gameId);
      refreshGames();
    }));
    return () => offs.forEach((f) => f && f());
  }, [narrow]);

  // Global command palette: Cmd+K (macOS) / Ctrl+K (others).
  // Keyboard shortcuts: Ctrl+Enter to run game, Ctrl+S to save,
  // Ctrl+Z to undo, Ctrl+Y or Ctrl+Shift+Z to redo.
  useEffect(() => {
    const handler = (e) => {
      if (shareCode || trial || document.querySelector('dialog[open]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (page!=='work') go('work');
        setPaletteOpen((v) => !v);
      }
      if(page!=='work') return;
      // Ctrl+Enter: trigger run game via events bus.
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        if (view === 'chat') setLayout('split');
        events.emit('studio:open-tab', { tab: 'preview' });
      }
      // Ctrl+S: save current game (prevent browser save dialog).
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        events.emit('studio:save-game');
      }
      // Ctrl+Z: undo last action (skip when focus is in an input/textarea
      // so the browser's native text undo still works for text editing).
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        const tag = (e.target?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        e.preventDefault();
        events.emit('chat:trigger-undo');
      }
      // Ctrl+Y or Ctrl+Shift+Z: redo.
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        const tag = (e.target?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        e.preventDefault();
        events.emit('chat:trigger-redo');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [page, request, sessionId, view, shareCode, trial]);

  return (
    <div className={shareCode?'app':'app gp-app'}>
      {shareCode ? (
        <PlayShare shareCode={shareCode} onExit={exitShare} />
      ) : (
        <>
          <Topbar page={page} go={go} layout={view} setLayout={setLayout} busy={busy}
            openCommands={()=>setPaletteOpen(true)} launch={launch} sessionId={sessionId}
            reset={()=>{setSessionId(null);setRequest({});}}/>
          <CreatorHome page={page} launch={launch} busy={busy}
            openGame={openGame} refreshGames={refreshGames}/>
          {(request || selectedGameId || page==='work') && (
            <main className={`main layout-${view}`} hidden={page!=='work'}>
              <section className="col col-chat" hidden={view==='studio'}>
                <ChatPanel request={request} onBusy={setBusy} sessionId={sessionId}
                  onSessionChange={setSessionId} onGamesChanged={refreshGames}
                  selectedGenre={games.find(game=>game.id===selectedGameId)?.genre}
                  selectedGameId={selectedGameId} onSelectGame={setSelectedGameId}/>
              </section>
              <section className="col col-studio" hidden={view==='chat'}>
                <StudioPanel library={games} trialOpen={rehearsing||!!trial||page!=='work'||view==='chat'||paletteOpen}
                  gameId={selectedGameId} onGamesChange={refreshGames}
                  onSelectGame={setSelectedGameId} sessionId={sessionId}/>
              </section>
            </main>
          )}
          {trial && <Suspense fallback={null}><TrialStudio request={trial} sessionId={sessionId} onSession={setSessionId}
            onStudy={busy ? null : (gameId,action,display,planEdit)=>{
              setTrial(null);
              setSelectedGameId(gameId);
              setLayout(narrow ? 'chat' : 'split');
              events.emit('chat:send',{message:action+' game#'+gameId,display,planEdit});
            }}
            onOpen={gameId => { setTrial(null); events.emit('studio:select-game',{gameId}); }}
            onClose={() => setTrial(null)} onSaved={refreshGames} /></Suspense>}
          <CommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            selectedGameId={selectedGameId}
            sessionId={sessionId}
          />
        </>
      )}
    </div>
  );
}
