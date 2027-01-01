import { useI18n } from '../i18n/Language.jsx';
import { useEffect, useRef, useState } from 'react';
import { createLane, supportsTrial } from '../gameplay/trials.js';
import { getEngine, getLabel } from '../gameplay/registry.js';
import {
  setupPlayfield, bindGamePointer, FX_PRESETS, createFx, updateFx, renderFx,
  applyEnvironment, createShake, shakeTrigger, shakeOffset,
} from '../gameplay/engine.js';
import { createAudioRuntime, pickTrackForGenre } from '../gameplay/audio.js';
import { readProfile, writeProfile, mergeStats, evaluateAchievements } from '../gameplay/progress.js';
import WorldRehearsal from './WorldRehearsal.jsx';
import ResonancePanel from './ResonancePanel.jsx';
import {forgetResonance} from '../gameplay/resonance.js';
import WeavePanel from './WeavePanel.jsx';
import { summarizeSailing } from '../gameplay/chapterEvolution.js';
import { createJourney } from '../gameplay/journey.js';
import events from '../services/events.js';

/**
 * GamePreview - playable game canvas.
 * Routes to the genre engine registry, merges agent-configured controls, and
 * renders the shared presentation layer (particles, environment, screen shake).
 * Round 6 adds an immersive runtime: procedural soundtrack + SFX, touch pad,
 * gamepad input, achievement unlocks and a persistent best score.
 */
export default function GamePreview({ game, suspended = false, studio, onChapter, roomStart }) {
  const tr = useI18n();
  const [draft, setDraft] = useState(null);
  const dialog = useRef(null);
  if (!studio) return <PreviewSession roomStart={roomStart} game={game} suspended={suspended} onChapter={onChapter} />;
  return <>
    <PreviewSession game={game} suspended={suspended || !!draft} studio={studio}
      onTry={(config, startChapter, dashInterval, genre='weave',practice) => {
        // No game ID, so this session cannot load or commit world progress.
        setDraft({ name:tr(genre==='weave'?'航路试演':'试玩分支'), genre, config, startChapter, dashInterval, ...(practice && {practice,trialSeed:42}), audio:game.audio, environment:game.environment, vfx:game.vfx });
        dialog.current.showModal();
      }} />
    <dialog className="weave-dialog" aria-label={draft?.name || tr("航路试演")} ref={dialog} onClose={() => setDraft(null)}>
      {draft?.dashInterval ? <WorldRehearsal draft={draft} suspended={suspended}/> :
        draft && <PreviewSession game={draft} suspended={suspended} />}
      <footer>{tr("试演不计入存档")}<button className="btn-primary" onClick={() => dialog.current.close()}>{tr("返回编排")}</button></footer>
    </dialog>
  </>;
}

const touchLabels = {
  left:'←', right:'→', up:'↑', down:'↓', shoot:'射击', jump:'跳跃', launch:'发射',
  attack:'攻击', skill_fire:'火球', skill_heal:'治愈', defend:'防御', light:'轻拳',
  heavy:'重拳', block:'防御', start_wave:'下一波', descend:'下层', end_turn:'结束',
  gather:'采集', next:'继续', start_battle:'开战', reset:'重洗',
  lane0:'D', lane1:'F', lane2:'J', lane3:'K',
};
const directions = ['left','up','down','right'];

function TouchPad({genre, engine, enabled, controller}) {
  const tr = useI18n();
  if (enabled === false) return null;
  const keys = new Set(Object.values(engine.keys));
  // Some engines inherit unused directions and fire from the default key map.
  if (['simulation','racing'].includes(genre)) keys.delete('shoot');
  if (['racing','platformer'].includes(genre)) { keys.delete('up'); keys.delete('down'); }
  const pad = directions.filter(key => keys.has(key));
  const actions = [...keys].filter(key => !directions.includes(key) && !['confirm','clear'].includes(key));
  function button(action) {
    const number = action.match(/(\d+)$/);
    const label = action === 'shoot' && engine.actionLabel ? engine.actionLabel :
      genre === 'weave' && action === 'shoot' ? '冲刺' :
      touchLabels[action] || (number ? Number(number[1])+1 : action);
    const release = () => controller.current?.release(action);
    return <button key={action} type="button" className={'touch-btn'+(pad.includes(action)?'':' touch-btn-action')}
      onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);controller.current?.press(action);}}
      onPointerUp={release} onLostPointerCapture={release} onPointerCancel={release}
      onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();controller.current?.press(action);}}}
      onKeyUp={release} onBlur={release}>{tr(label)}</button>;
  }
  return <div data-arcade={engine.resolution ? true : undefined} className={enabled?'touch-pad':'touch-pad touch-auto'} role="group" aria-label={tr("触屏操作")}>
    {pad.map(button)}{actions.map(button)}
  </div>;
}

function PreviewSession({ game, suspended, studio, onTry, onChapter, roomStart }) {
  const tr = useI18n();
  const language = useRef(tr);
  language.current = tr;
  const composing = Boolean(studio);
  const [relay,setRelay] = useState(null);
  const [sailing,setSailing] = useState(null);
  const [journey, setJourney] = useState({ count: 0 });
  const suspendedRef = useRef(suspended);
  const canvasRef = useRef(null);
  const stateRef = useRef(null);
  const resetRef = useRef(null);
  const audioRef = useRef(null);
  const touchRef = useRef(null);
  const overRef = useRef(false);
  const [chapter, setChapter] = useState(null);
  useEffect(() => {
    if (chapter) onChapter?.(chapter.index);
  }, [chapter, onChapter]);
  const [status, setStatus] = useState('ready');
  const [score, setScore] = useState(0);
  const [over, setOver] = useState(false);
  const [best, setBest] = useState(0);
  const [muted, setMuted] = useState(false);
  const [toasts, setToasts] = useState([]);
  // Runtime control state driven by the control_runtime agent tool.
  const speedRef = useRef(1);
  const invincibleRef = useRef(false);
  const godmodeRef = useRef(false);
  const pausedRef = useRef(false);
  useEffect(() => {
    suspendedRef.current = suspended;
    audioRef.current?.setMuted(suspended || muted);
  }, [suspended, muted]);

  const genre = (game?.genre || 'adventure').toLowerCase();
  const engine = getEngine(genre);
  useEffect(() => {
    if (composing && genre === 'weave') canvasRef.current?.scrollIntoView({ block: 'nearest' });
  }, [composing, genre, game?.id]);
  const presentation = game?.config?.presentation || {};
  const controls = game?.config?.controls || {};

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const field = setupPlayfield(canvas,engine);
    const {width:W,height:H} = field;
    const keysDown = new Set();
    const padActions = new Set();
    const touchHeld = new Set();
    const touchTaps = new Set();

    // Custom controls: merge the agent-configured remap over the engine's
    // default key map (action -> key stored on config.controls.remap).
    const keymap = { ...engine.keys };
    const remap = controls.remap || {};
    for (const [action, key] of Object.entries(remap)) {
      for (const k of Object.keys(keymap)) {
        if (keymap[k] === action) delete keymap[k];
      }
      if (key) keymap[key] = action;
    }

    // Ambient particle systems from game.vfx plus the environment weather.
    const fxListRef = { current: [] };
    const buildFx = () => {
      const list = [];
      for (const e of (Array.isArray(game?.vfx) ? game.vfx : [])) {
        if (e && e.enabled !== false && e.preset) list.push(createFx(e, W, H));
      }
      const weather = game?.environment?.weather;
      if (weather && FX_PRESETS[weather]) list.push(createFx({ preset: weather }, W, H));
      fxListRef.current = list;
    };
    const envRef = { current: game?.environment || null };
    const shake = createShake();
    const reducedMotion = Boolean(presentation.reducedMotion);
    const prevScoreRef = { current: 0 };
    const lastPickupAt = { current: 0 };

    // Audio runtime: procedural soundtrack + synthesized gameplay effects.
    const audio = createAudioRuntime();
    audioRef.current = audio;
    audio.setVolume(presentation.volume ?? 0.7);
    audio.setMuted(suspendedRef.current || Boolean(presentation.muted));
    setMuted(Boolean(presentation.muted));
    const track = pickTrackForGenre(game?.audio?.composed, genre);

    // Local profile: best score, cumulative wins/deaths, unlocked achievements.
    const profileRef = { current: readProfile(game?.id) };
    setBest(profileRef.current.best);

    let journeyRecorder, previous, assisted;
    setSailing(null);
    let lane,waitingForInput;
    const reset = (fresh=false) => {
      if (fresh===true) previous=undefined;
      pausedRef.current = false;
      assisted = false;
      if (composing) {
        journeyRecorder = createJourney();
        setJourney({ count: 0 });
      }
      if (!game?.id && Number.isInteger(game?.trialSeed) && supportsTrial(genre)) {
        lane=createLane(genre,game,game.trialSeed);
        // Re-running the prefix keeps the seeded generator aligned for
        // subsequent spawns. The preview is private and starts paused.
        for(const input of game.trialInputs || []) lane.step(input);
      }
      // A handoff is private. Preserve the exact game state, clear
      // the guide's pointer destination, and wait for the player's first input.
      const handoff=!!roomStart && !game?.id && ['adventure','racing','snake','breakout','platformer'].includes(genre) && !lane;
      waitingForInput=handoff || !!(lane && game.trialInputs);
      const s = handoff ? structuredClone(roomStart)
        : lane?.state ?? engine.init(field, game?.config || {}, game?.id, previous, game?.startChapter);
      if (waitingForInput) {
        if (genre==='shooter') s.held=false;
        if (s.relay) s.relay.sound=null;
        if (genre==='racing') { s._leftLock=false; s._rightLock=false; s.tap=0; }
        if (genre==='snake') s.nextDir=s.dir;
        if (genre==='platformer') { s.held=false; s.player.buffer=0; }
        s.target=null; s.sound=null; s.note=null;
        canvas.focus({preventScroll:true});
      }
      previous = stateRef.current = s;
      if (composing) setRelay(s.relay ? {...s.relay} : null);
      setChapter(genre === 'weave' && s.chapters?.length > 1 ? { title:s.title, index:s.chapter } : null);
      keysDown.clear(); touchHeld.clear(); touchTaps.clear();
      overRef.current = false;
      setScore(s.score ?? 0);
      setOver(false);
      setStatus('running');
      setToasts([]);
      buildFx();
      prevScoreRef.current = s.score ?? 0;
      if (track) audio.playTrack(track, { loop: true });
      audio.playSfx('onButton');
    };
    resetRef.current = reset;
    reset();

    // A quick tap between animation frames still reaches the next input sample.
    touchRef.current = {
      press(action) {
        if (suspendedRef.current || pausedRef.current) return;
        audio.unlock();
        touchHeld.add(action);
        touchTaps.add(action);
      },
      release(action) { touchHeld.delete(action); },
    };

    // Gamepad polling: D-pad axes drive movement, buttons drive jump/shoot.
    const pollGamepad = () => {
      padActions.clear();
      if (!controls.gamepad || typeof navigator === 'undefined' || !navigator.getGamepads) return;
      const pads = navigator.getGamepads();
      const gp = pads && pads[0];
      if (!gp) return;
      const ax = gp.axes[0] || 0;
      const ay = gp.axes[1] || 0;
      if (ax < -0.3) padActions.add('left');
      else if (ax > 0.3) padActions.add('right');
      if (ay < -0.3) padActions.add('up');
      else if (ay > 0.3) padActions.add('down');
      if (gp.buttons[0] && gp.buttons[0].pressed) padActions.add('jump');
      if (gp.buttons[1] && gp.buttons[1].pressed) padActions.add('shoot');
    };

    let raf;
    let acc = 0;
    let last = performance.now();
    const loop = (now) => {
      if (suspendedRef.current) {
        keysDown.clear(); touchHeld.clear(); touchTaps.clear();
        last = now;
        raf = requestAnimationFrame(loop);
        return;
      }
      const s = stateRef.current;
      if (!s) { raf = requestAnimationFrame(loop); return; }

      pollGamepad();

      // Respect the agent-controlled pause and speed multiplier.
      const dt = Math.min(.1, (now - last) / 1000);
      last = now;
      if (pausedRef.current) clearInput();
      if (!pausedRef.current) {
        acc += dt * speedRef.current;
        // Run update at a fixed-step scaled by speed for deterministic feel.
        const step = 1 / 60;
        while (acc >= step) {
          const input = readInput(keymap, keysDown, padActions);
          for (const action of touchHeld) input[action] = true;
          for (const action of touchTaps) input[action] = true;
          touchTaps.clear();
          if (waitingForInput) {
            if (!s.target && !s.trigger && !s.tap && !Object.keys(input).length) { acc=0; break; }
            waitingForInput=false;
          }
          // Apply invincibility: suppress damage by clearing enemy collisions.
          if (s.player && (invincibleRef.current || s.player.invincible)) s.player.invincible = invincibleRef.current;
          // God mode: grant max score and one-hit kills.
          if (godmodeRef.current) {
            if (s.player) { s.player.hp = 999; s.player.atk = 9999; }
            if (s.enemies) s.enemies.forEach((e) => { e.hp = 1; });
          }
          if (invincibleRef.current || godmodeRef.current || speedRef.current !== 1) assisted = true;
          if (assisted && s.relay) s.relay.assisted=true;
          const paths=s.relay?.paths;
          if (lane) lane.step(input);
          else engine.update(s, input);
          if(composing && !assisted && paths!==s.relay?.paths) setRelay({...s.relay});
          engine.audio?.(s, audio, track);
          if (journeyRecorder?.step(s, input)) setJourney(journeyRecorder.snapshot());
          acc -= step;
        }
      }

      // Sync display state; a score gain kicks a small screen shake and chime.
      if (s.score !== undefined) {
        if (s.score > prevScoreRef.current) {
          if (!reducedMotion) shakeTrigger(shake, 3.5);
          if (!engine.audio && now - lastPickupAt.current > 220) {
            audio.playSfx('onPickup');
            lastPickupAt.current = now;
          }
        }
        prevScoreRef.current = s.score;
        setScore((prev) => (prev === s.score ? prev : s.score));
      }
      const isOver = Boolean(s.over || s.solved);
      if (isOver !== overRef.current) {
        const solved = Boolean(s.solved);
        overRef.current = isOver;
        setOver(isOver);
        setStatus(isOver ? 'over' : (pausedRef.current ? 'paused' : 'running'));
        if (isOver) {
          if (composing && s.relay && !assisted) setRelay({...s.relay});
          if (composing && genre === 'weave' && !assisted) {
            const run = summarizeSailing(s);
            if (run) setSailing({id:game.id,run});
          }
          if (s.nextTitle) setChapter({ title:s.title, index:s.chapter, next:s.nextTitle });
          audio.playSfx(solved ? 'onWin' : 'onLose');
          // Fold this session into the persistent profile, then unlock badges.
          const session = {
            score: Number(s.score) || 0,
            wins: solved ? 1 : 0,
            deaths: solved ? 0 : 1,
            level: Number(s.level) || 0,
          };
          const profileNow = mergeStats(profileRef.current, session);
          const evalStats = {
            score: profileNow.best,
            wins: profileNow.wins,
            deaths: profileNow.deaths,
            level: profileNow.level,
          };
          const newly = evaluateAchievements(
            game?.meta?.achievements, evalStats, profileNow.achievements,
          );
          if (newly.length) {
            profileNow.achievements = [...profileNow.achievements, ...newly.map((a) => a.id)];
            setToasts(newly.map((a) => ({ id: a.id, icon: a.icon || '🏅', name: a.name })));
          }
          profileRef.current = profileNow;
          writeProfile(game?.id, profileNow);
          setBest(profileNow.best);
        }
      }

      // World pass (shaken unless reduced motion) then grading + particles.
      const off = reducedMotion ? { x: 0, y: 0 } : shakeOffset(shake, dt);
      ctx.save();
      ctx.translate(off.x, off.y);
      if (genre==='weave' || engine.resolution) engine.render(s,ctx,language.current);
      else engine.render(s,ctx);
      ctx.restore();
      if (envRef.current) applyEnvironment(envRef.current, ctx, W, H, now / 1000);
      for (const fx of fxListRef.current) {
        updateFx(fx, dt, W, H);
        renderFx(fx, ctx);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const clearInput = () => {
      keysDown.clear(); touchHeld.clear(); touchTaps.clear(); padActions.clear();
    };
    const onBlur = () => {
      clearInput();
      if (engine.resolution && stateRef.current?.frame && !overRef.current && !suspendedRef.current) {
        pausedRef.current = true;
        setStatus('paused');
      }
    };
    window.addEventListener('blur', onBlur);
    const onKey = (e) => {
      if (suspendedRef.current || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.type === 'keydown' && (e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target?.tagName))) return;
      if (e.type==='keydown' && overRef.current && !e.repeat && (genre==='snake' || genre==='breakout') &&
          (e.key===' ' || e.key==='Enter')) {e.preventDefault();reset();return;}
      const k = keymap[e.key];
      if (!k) return;
      e.preventDefault();
      audio.unlock();
      if (e.type === 'keydown') {
        if ((k === 'shoot' || k === 'confirm' || k === 'reset' || k === 'jump') && overRef.current && !e.repeat) {
          reset();
          return;
        }
        if (!e.repeat && !engine.audio) {
          if (k === 'jump') audio.playSfx('onJump');
          else if (k === 'shoot') audio.playSfx('onShoot');
        }
        if (pausedRef.current) return;
        if (!e.repeat && engine.resolution) touchTaps.add(k);
        keysDown.add(k);
      } else {
        keysDown.delete(k);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);

    // Canvas pointer interactions (puzzle clicks, sandbox build/delete, etc.)
    const unbindPointer = bindGamePointer(canvas,engine,(x,y,right,dragging) => {
      if (suspendedRef.current || pausedRef.current) return;
      if (!dragging) {
        audio.unlock();
        canvas.focus({ preventScroll: true });
      }
      if (engine.onPointer && stateRef.current) {
        if (journeyRecorder?.tap(stateRef.current, x, y)) setJourney(journeyRecorder.snapshot());
        (engine.onScreenPointer ?? engine.onPointer).call(engine,stateRef.current,x,y,right,dragging);
      }
    });

    // Listen for runtime control commands emitted by the control_runtime agent
    // tool (forwarded from StudioPanel via the runtime:command event).
    const onRuntime = ({ command, speed, entity, count, enabled }) => {
      if (['invincible','godmode','win','lose','spawn','speed'].includes(command)) assisted = true;
      switch (command) {
        case 'restart': reset(); break;
        case 'speed': if (typeof speed === 'number') speedRef.current = speed; break;
        case 'pause': clearInput(); pausedRef.current = true; setStatus('paused'); break;
        case 'resume': pausedRef.current = false; setStatus('running'); break;
        case 'invincible': invincibleRef.current = enabled ?? true; break;
        case 'godmode': godmodeRef.current = enabled ?? true; break;
        case 'win': if (stateRef.current) { stateRef.current.over = true; stateRef.current.solved = true; } break;
        case 'lose': if (stateRef.current) stateRef.current.over = true; break;
        case 'spawn': {
          // Inject test entities into the engine state if supported.
          const s = stateRef.current;
          if (!s) break;
          const n = count || 1;
          if (engine.spawnEntity) {
            for (let i = 0; i < n; i++) engine.spawnEntity(s, entity || 'enemy');
          } else if (s.enemies) {
            for (let i = 0; i < n; i++) s.enemies.push({ x: Math.random() * 640, y: Math.random() * 400, hp: 1 });
          }
          break;
        }
      }
    };
    events.on('runtime:command', onRuntime);

    // Audio commands from manage_audio (mute / volume / stop / audition).
    const onAudioCommand = (payload = {}) => {
      const command = payload.command || 'play';
      if (command === 'mute') { audio.setMuted(true); setMuted(true); }
      else if (command === 'unmute') { audio.setMuted(false); setMuted(false); }
      else if (command === 'volume') { audio.setVolume(payload.value ?? payload.volume); }
      else if (command === 'stop') { audio.stop(); }
      else if (command === 'play') {
        const requested = payload.track || payload.entry;
        const played = requested && requested.tracks
          ? requested
          : pickTrackForPhaseSafe(game?.audio?.composed, requested?.mood);
        if (played) { audio.unlock(); audio.playTrack(played, { loop: true }); }
      }
    };
    events.on('studio:audio-command', onAudioCommand);
    events.on('studio:play-audio', onAudioCommand);

    // Checkpoint state: capture/restore live runtime state for the
    // checkpoint_state agent tool. Snapshots are stored locally in-memory.
    const runtimeCheckpoints = {};
    const onSaveCheckpoint = ({ checkpoint }) => {
      if (!checkpoint?.id || !stateRef.current) return;
      try {
        runtimeCheckpoints[checkpoint.id] = JSON.parse(JSON.stringify(stateRef.current));
      } catch (_) { /* non-serializable state, skip */ }
    };
    const onLoadCheckpoint = ({ checkpoint }) => {
      if (!checkpoint?.id || !runtimeCheckpoints[checkpoint.id]) return;
      const snap = runtimeCheckpoints[checkpoint.id];
      assisted = true;
      // Merge saved fields back into the live state (keep non-serializable refs).
      Object.keys(snap).forEach((k) => { stateRef.current[k] = snap[k]; });
      overRef.current = false;
      setOver(false);
      setStatus('running');
    };
    events.on('runtime:save-checkpoint', onSaveCheckpoint);
    events.on('runtime:load-checkpoint', onLoadCheckpoint);

    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) {
      canvas.focus?.({ preventScroll: true });
    }
    return () => {
      cancelAnimationFrame(raf);
      audio.dispose();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      unbindPointer();
      window.removeEventListener('blur', onBlur);
      events.off('runtime:command', onRuntime);
      events.off('studio:audio-command', onAudioCommand);
      events.off('studio:play-audio', onAudioCommand);
      events.off('runtime:save-checkpoint', onSaveCheckpoint);
      events.off('runtime:load-checkpoint', onLoadCheckpoint);
    };
  }, [composing, genre, game?.id, roomStart, game?.trialSeed, JSON.stringify(game?.config), JSON.stringify(game?.vfx), JSON.stringify(game?.environment), JSON.stringify(game?.audio?.composed), JSON.stringify(game?.meta?.achievements)]);

  const palette=game?.theme?.palette;
  const handleRestart = () => resetRef.current?.();
  const togglePause = () => {
    pausedRef.current = !pausedRef.current;
    setStatus(pausedRef.current ? 'paused' : 'running');
    canvasRef.current?.focus({preventScroll:true});
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    audioRef.current?.setMuted(next);
  };

  return (
    <div className="game-preview" style={palette && {borderColor:palette.primary}}>
      <div className="preview-head" style={palette && {background:palette.bg,color:palette.accent,borderBottomColor:palette.secondary}}>
        <span className="preview-title">{game?.name || tr("未命名游戏")}</span>
        {chapter && <span className="preview-chapter">{chapter.title}</span>}
        <span className="preview-genre">{tr(getLabel(genre))}</span>
        <span className={`preview-status ${status}`}>
          {status === 'running' ? tr("运行中") : status === 'over' ? tr("已结束") : status === 'paused' ? tr("已暂停") : tr("就绪")}
        </span>
      </div>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        className={genre === 'weave' || engine.resolution ? 'preview-canvas weave-canvas' : 'preview-canvas'}
        aria-label={tr("游戏预览画布")}
      />
      {/* Achievement unlock toasts, persistent across the session. */}
      {toasts.length > 0 && (
        <div className="preview-toasts">
          {toasts.map((t) => (
            <div key={t.id} className="toast-chip">
              <span className="toast-icon">{t.icon}</span> {tr("解锁成就「")}{t.name}」
            </div>
          ))}
        </div>
      )}
      <TouchPad genre={genre} engine={engine} enabled={controls.touchPad} controller={touchRef}/>
      <div className="preview-foot">
        <span>{tr("得分")} <b>{score}</b></span>
        {best > 0 && <span className="preview-best">{tr("最佳")} <b>{best}</b></span>}
        <span className="preview-controls">{tr(genre==='adventure' && game?.config?.phaseRooms ? '踩换相台切换门 · H 或 ? 查看路线' : engine.hint)}</span>
        <button className="btn-ghost btn-sm" onClick={toggleMute} title={tr("切换声音")}>
          {muted ? tr("静音") : tr("声音")}
        </button>
        {engine.resolution && !over && <button className="btn-ghost btn-sm" onClick={togglePause}>
          {tr(status==='paused'?'继续':'暂停')}
        </button>}
        {over && (
          <button className="btn-ghost btn-sm" onClick={handleRestart}>{chapter?.next ? '继续 · ' + chapter.next + ' →' : tr("重新开始")}</button>
        )}
      </div>
      {studio && relay?.id===game.id && relay && <ResonancePanel key={game.id+game.updatedAt} game={game}
        relay={relay} muted={muted} onTry={onTry} onForget={()=>{
          if (forgetResonance(game.id,genre)) resetRef.current?.(true);
          else setRelay({...relay,saveFailed:true});
        }} {...studio}/>}
      {studio && <WeavePanel key={game.id + JSON.stringify([game.config?.weave, game.config?.voyage])} currentChapter={chapter?.index} sailing={sailing?.id === game.id ? sailing.run : null} game={game} onTry={onTry} journey={journey} suspended={suspended} {...studio} />}
      {/* Runtime checkpoints managed by the checkpoint_state agent tool. */}
      {Array.isArray(game?.checkpoints) && game.checkpoints.length > 0 && (
        <div className="checkpoint-bar">
          <span className="checkpoint-label">{tr("💾 检查点")}</span>
          {game.checkpoints.map((cp) => (
            <button
              key={cp.id}
              className="checkpoint-chip"
              onClick={() => events.emit('runtime:load-checkpoint', { gameId: game.id, checkpoint: cp })}
              title={`加载 ${cp.name}`}
            >
              {cp.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Resolve an audition request: prefer a track object, otherwise match mood,
 * otherwise fall back to the first composed track.
 */
function pickTrackForPhaseSafe(composed, mood) {
  const list = Array.isArray(composed) ? composed.filter((t) => t && t.tracks) : [];
  if (!list.length) return null;
  if (mood) {
    const hit = list.find((t) => (t.mood || '') === mood);
    if (hit) return hit;
  }
  return list[0];
}

function readInput(keyMap, keysDown, extra) {
  const input = {};
  for (const action of Object.values(keyMap)) {
    if (keysDown.has(action) || (extra && extra.has(action))) input[action] = true;
  }
  return input;
}
