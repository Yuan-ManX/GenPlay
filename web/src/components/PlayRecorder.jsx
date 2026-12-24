import { useI18n } from '../i18n/Language.jsx';
import { useEffect, useRef, useState } from 'react';
import { getEngine } from '../gameplay/registry.js';
import { createLane, variants, trialFrames } from '../gameplay/trials.js';
import { actionsFor, encodeInput, decodeInput } from '../gameplay/evolution.js';
import { api } from '../services/api.js';

export const actionLabels = { left:'←', up:'↑', down:'↓', right:'→', jump:'跳跃', launch:'发球', shoot:'射击' };

export default function PlayRecorder({ game, seed, sessionId, onSession, onResult, previous = [], onBack }) {
  const tr = useI18n();
  const stage = useRef(null);
  const canvas = useRef(null);
  const controls = useRef(null);
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const engine = getEngine(game.genre);
  const actions = actionsFor(game.genre);

  useEffect(() => {
    const node = stage.current;
    const ctx = canvas.current.getContext('2d');
    const allowed = actionsFor(game.genre);
    const held = new Map();
    const taps = new Set();
    let lane, tape, mode, raf, last, carry;
    const draw = () => {
      lane.draw(ctx,tr);
      setView({ ...lane.report(), mode });
    };
    function pause(next = 'paused') {
      cancelAnimationFrame(raf);
      held.clear();
      taps.clear();
      mode = next;
      if (next === 'paused') node.focus({ preventScroll:true });
      draw();
    }
    function reset() {
      lane = createLane(game.genre, variants(game)[0], seed);
      tape = [];
      pause('ready');
      setError('');
      node.focus({ preventScroll:true });
    }
    function tick(now) {
      carry += Math.max(0, Math.min(100, now - last)) * 0.06;
      last = now;
      while (carry >= 1) {
        // Preserve even a short tap between two fixed updates.
        const mask = encodeInput(allowed, new Set([...held.values(), ...taps]));
        taps.clear();
        tape.push(mask);
        lane.step(decodeInput(allowed, mask));
        if (lane.state.over || lane.state.won || tape.length === trialFrames) return pause('done');
        carry--;
      }
      draw();
      raf = requestAnimationFrame(tick);
    }
    function press(id, action) {
      if (!allowed.includes(action) || mode === 'done' || mode === 'busy') return;
      held.set(id, action);
      taps.add(action);
      if (mode === 'live') return;
      mode = 'live';
      node.focus({ preventScroll:true });
      last = performance.now();
      carry = 0;
      raf = requestAnimationFrame(tick);
    }
    const key = e => {
      if (e.type === 'keyup') { held.delete(e.code); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'BUTTON') return;
      const action = engine.keys[e.key];
      if (!allowed.includes(action)) return;
      e.preventDefault();
      if (!e.repeat) press(e.code, action);
    };
    const blur = () => { if (mode === 'live') pause(); };
    try { reset(); } catch (err) { setError(err.message); return; }
    controls.current = {
      reset, pause, press, release:id => held.delete(id),
      finish() { pause('busy'); return { tape:tape.slice(), final:lane.report() }; },
    };
    node.addEventListener('keydown', key);
    node.addEventListener('keyup', key);
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', blur);
    return () => {
      cancelAnimationFrame(raf);
      node.removeEventListener('keydown', key);
      node.removeEventListener('keyup', key);
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', blur);
      controls.current = null;
    };
  }, [game, seed, engine]);

  async function evolve() {
    if (busy || !controls.current) return;
    const capture = controls.current;
    const { tape, final } = capture.finish();
    setBusy(true);
    setError('');
    try {
      const response = await api.editorAction('compare_feel', {
        gameId:game.id, seed, recording:{ updatedAt:game.updatedAt, tape, previous },
      }, sessionId);
      if (controls.current !== capture) return;
      const result = response.result;
      if (!result?.ok || !result.steps) throw new Error(result?.error || '未能完成分析，请再试一次');
      const original = result.results[0];
      if (original.frame !== final.frame || original.score !== final.score || original.status !== final.status) {
        throw new Error('录制与复测结果不一致，请重新打开作品再录一局');
      }
      if (!sessionId) onSession(response.sessionId);
      onResult({ ...result, recordings:[...previous, { seed, tape }] });
    } catch (err) {
      if (controls.current !== capture) return;
      capture.pause('done');
      setError(err.message);
      setBusy(false);
    }
  }

  const running = view?.mode === 'live';
  return <div className="trial-stage play-recorder" ref={stage} tabIndex={0}>
    <p>{tr("第")} {previous.length + 1} {tr("局 · 《")}{game.name}{tr("》原版 · 种子")} {seed} · {tr(engine.hint)}</p>
    <canvas ref={canvas} width="640" height="400" aria-label={tr("实玩录制画布")} />
    {view && <>
      <div className="record-line">
        <b>{({ready:'按下方向键或下方按钮开始',live:'录制中',paused:'已暂停，操作即可继续',done:'录制结束',busy:'正在试算'})[view.mode]}</b>
        <span>{view.score} {tr("分")}　{(view.frame / 60).toFixed(2)} / 10 s</span>
      </div>
      <progress max={trialFrames} value={view.frame} aria-label={tr("录制进度")} />
      <div className="trial-actions">
        <div className="trial-pad">
          {actions.map(action => <button key={action} disabled={busy || view.mode === 'done'}
            onPointerDown={e => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              controls.current.press(e.pointerId, action);
            }}
            onLostPointerCapture={e => controls.current?.release(e.pointerId)}
            onClick={e => {
              if (e.detail === 0) {
                controls.current.press('button', action);
                controls.current.release('button');
              }
            }}>{tr(action==='shoot' && engine.actionLabel || actionLabels[action])}</button>)}
        </div>
        {running && <button className="btn-ghost" onClick={() => controls.current.pause()}>{tr("暂停")}</button>}
        <button className="btn-ghost" disabled={busy} onClick={() => controls.current.reset()}>{tr("重录")}</button>
        <button className="btn-primary" disabled={busy || !view.frame} onClick={evolve}>{busy ? tr("试算中…") : previous.length ? '合并试算 ' + (previous.length + 1) + ' 局' : tr("用这局进化")}</button>
        {previous.length > 0 && <button className="btn-ghost" disabled={busy} onClick={onBack}>{tr("返回回放")}</button>}
      </div>
      <p>{tr("每局录满 1 秒可织成回声航路。开始试算时会发送本组")} {previous.length + 1} {tr("局的游戏动作，GenPlay 只暂存结果摘要和生成的乐谱，不计入成绩。")}</p>
    </>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
