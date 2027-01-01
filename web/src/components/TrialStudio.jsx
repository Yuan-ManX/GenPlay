import { useI18n } from '../i18n/Language.jsx';
import { useEffect, useRef, useState } from 'react';
import { createTrial, demoInput, trialFrames, trialSeed } from '../gameplay/trials.js';
import { getEngine } from '../gameplay/registry.js';
import { api } from '../services/api.js';
import { actionsFor, describeChange, maxRounds, replayTrial, tryMove } from '../gameplay/evolution.js';
import PlayRecorder, { actionLabels } from './PlayRecorder.jsx';
import { LandingComparison } from './LandingStudio.jsx';
import { LayoutComparison } from './RouteStudio.jsx';
import BranchReplay from './BranchReplay.jsx';
import OpeningReplay from './OpeningReplay.jsx';
import EchoVoyage from './EchoVoyage.jsx';
import '../styles/trial.css';

export default function TrialStudio({ request, sessionId, onSession, onClose, onSaved, onOpen, onStudy }) {
  const tr = useI18n();
  const dialog = useRef(null);
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  const [recording, setRecording] = useState(!!request.payload?.record);
  const [evolution, setEvolution] = useState(null);
  const [layout,setLayout]=useState(false);
  const [branch,setBranch]=useState(false);
  const [landing,setLanding]=useState(null);
  const [opening,setOpening]=useState(null);
  const [echo, setEcho] = useState(request.payload?.echo);
  const [saved, setSaved] = useState({});
  const [seed, setSeed] = useState(request.payload?.seed ?? trialSeed);
  function startRecording(nextSeed) {
    if (evolution?.rounds.length === maxRounds) setEvolution(null);
    setSeed(evolution ? (evolution.seed + 1) >>> 0 : nextSeed);
    setRecording(true);
  }
  useEffect(() => {
    const node = dialog.current;
    setGame(null);
    setOpening(null);
    setBranch(false);
    setLanding(null);
    setLayout(false);
    setError('');
    setEvolution(null);
    setEcho(request.payload?.echo);
    setSaved({});
    setRecording(!!request.payload?.record);
    setSeed(request.payload?.seed ?? trialSeed);
    node.showModal();
    let active = true;
    api.getGame(request.gameId).then(({ game }) => {
      if (!active) return;
      if (request.payload?.updatedAt && request.payload.updatedAt !== game.updatedAt) {
        throw new Error('原作已更新，请重新开始对比');
      }
      setGame(game);
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; node.close(); };
  }, [request]);

  const submit=(action,selection={})=>onStudy(game.id,action,tr(action),{replayId:evolution.replayId,...selection});
  return (
    <dialog className="trial" ref={dialog} aria-labelledby="trial-title" onCancel={onClose}
      onKeyDown={e => { if (!echo || e.ctrlKey || e.metaKey) e.stopPropagation(); }}
      onKeyUp={e => { if (!echo) e.stopPropagation(); }}>
      <header>
        <div><small>GENPLAY　/　PLAY STUDIO</small><h2 id="trial-title">{layout ? tr(evolution.landings?.length?'落点工坊':evolution.boardStudy?'关卡工坊':'飞驰赛道') : branch ? tr("实玩分支") : opening ? tr("开局调优") : echo ? tr("回声航路") : recording ? tr("录一局") : evolution ? tr("三局定手感") : tr("一局三变")}</h2></div>
        <button className="btn-ghost" onClick={onClose}>{tr("返回工作室 ×")}</button>
      </header>
      {error ? <p role="alert">{error}</p> : game
        ? layout && evolution.landings?.length
          ? <LandingComparison game={game} evolution={evolution} initial={landing ?? 0}
              back={()=>{setLayout(false);setLanding(null);}}
              compose={evolution.canCompose && (choice=>{setLanding(choice);setLayout(false);setBranch(true);})}
              review={onStudy && (landing=>submit('从实玩修复落点',{landing}))}/>
          : layout
          ? <LayoutComparison game={game} evolution={evolution} back={()=>setLayout(false)}
              review={onStudy && (pace=>submit(evolution.boardStudy?'从实玩生成关卡':'从实玩生成赛道',{pace}))}/>
          : branch
          ? <BranchReplay game={game} evolution={evolution} landing={landing} combination={branch==='combine' ? evolution.combination : null}
              back={()=>{setBranch(false);if(landing!=null) setLayout(true);}}
              sessionId={sessionId}
              review={onStudy && ((option,replayId)=>submit('从实玩生成分支',{option,replayId}))}/>
          : opening
          ? <OpeningReplay game={game} study={opening} recordings={evolution.recordings}
              back={()=>setOpening(null)} review={onStudy && (()=>submit('按实玩优化开局'))}/>
          : echo
          ? <EchoVoyage game={game} echo={echo} sessionId={sessionId} onOpen={onOpen}
              onBack={evolution ? () => setEcho(null) : null} onSaved={onSaved} />
          : recording
          ? <PlayRecorder game={game} seed={seed} sessionId={sessionId} onSession={onSession}
              previous={evolution?.recordings} onBack={() => setRecording(false)}
              onResult={result => { setEvolution(result); setRecording(false); }} />
          : <Session game={game} onCampaign={onStudy && (()=>submit('从实玩编排战役'))} onLayout={()=>setLayout(true)} onBranch={()=>setBranch(true)} onCombine={()=>setBranch('combine')} sessionId={sessionId} onStudy={setOpening} initialSeed={seed} onSaved={onSaved} evolution={evolution}
              saved={saved} setSaved={setSaved} onRecord={startRecording} onEcho={setEcho} />
        : <p role="status">{tr("正在读取已保存的作品…")}</p>}
    </dialog>
  );
}

function Session({ game, sessionId, onCampaign, onStudy, onLayout, onBranch, onCombine, initialSeed, onSaved, evolution, onRecord, saved, setSaved, onEcho }) {
  const tr = useI18n();
  const [demoSeed, setDemoSeed] = useState(initialSeed);
  const [index, setIndex] = useState((evolution?.rounds.length || 1) - 1);
  const round = evolution?.rounds[index];
  const seed = round?.seed ?? demoSeed;
  const [view, setView] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const draftKey = key => key + '-' + (evolution?.steps[key] ?? 30);
  const [edited, setEdited] = useState(false);
  const [previewMove, setPreviewMove] = useState(false);
  const advice = evolution?.advice;
  const move = previewMove ? advice?.move : null;
  const controls = useRef(null);
  const stage = useRef(null);
  const canvases = useRef([]);
  const engine = getEngine(game.genre);

  useEffect(() => {
    let trial;
    try {
      if (evolution) {
        const { tape } = evolution.recordings[index];
        const inputs = move ? tryMove(game.genre, tape, move) : tape;
        trial = replayTrial(game, seed, inputs, evolution.steps, evolution.recordings[index].practice);
      } else {
        trial = createTrial(game, seed);
      }
      setEdited(false);
    } catch (err) { setError(err.message); return; }
    const contexts = canvases.current.map(c => c.getContext('2d'));
    const keys = new Set();
    let mode = 'paused';
    let pivot = null;
    let raf;
    let previous;
    let carry = 0;
    const draw = () => {
      trial.draw(contexts,tr);
      setView({ mode, pivot, frame: trial.frame, length: trial.length, ended: trial.ended, results: trial.results() });
    };
    const pause = () => {
      mode = 'paused';
      keys.clear();
      cancelAnimationFrame(raf);
      draw();
    };
    const tick = now => {
      carry += Math.min(100, now - previous) * 0.06;
      previous = now;
      while (carry >= 1 && !trial.ended) {
        if (mode === 'replay') {
          if (trial.frame >= trial.length) return pause();
          trial.seek(trial.frame + 1);
        } else {
          trial.record(Object.fromEntries([...keys].map(key => [key, true])));
          pivot = trial.divergence;
        }
        carry--;
      }
      if (trial.ended) return pause();
      draw();
      raf = requestAnimationFrame(tick);
    };
    const play = next => {
      cancelAnimationFrame(raf);
      if (next === 'live') setEdited(true);
      if (trial.ended || (next === 'replay' && trial.frame === trial.length)) trial.seek(0);
      mode = next;
      previous = performance.now();
      carry = 0;
      stage.current.focus({ preventScroll: true });
      draw();
      raf = requestAnimationFrame(tick);
    };
    const keyHandler = e => {
      if (e.target.tagName === 'INPUT' || mode !== 'live' || e.ctrlKey || e.metaKey || e.altKey) return;
      const action = engine.keys[e.key];
      if (!action || (e.target.tagName === 'BUTTON' && e.key === 'Enter')) return;
      e.preventDefault();
      if (e.type === 'keydown') keys.add(action);
      else keys.delete(action);
    };
    const clear = () => { if (mode !== 'paused') pause(); };
    const node = stage.current;
    node.addEventListener('keydown', keyHandler);
    node.addEventListener('keyup', keyHandler);
    window.addEventListener('blur', clear);
    controls.current = {
      play, pause,
      seek(frame) { trial.seek(frame); pause(); },
      press(action) { if (mode !== 'live') play('live'); keys.add(action); },
      release(action) { keys.delete(action); },
    };
    if (!evolution) while (!trial.ended) trial.record(demoInput(game.genre, trial.frame));
    pivot = trial.divergence;
    trial.seek(move ? Math.max(0, move.frame - 31) : 0);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) draw();
    else play('replay');
    return () => {
      cancelAnimationFrame(raf);
      node.removeEventListener('keydown', keyHandler);
      node.removeEventListener('keyup', keyHandler);
      window.removeEventListener('blur', clear);
      controls.current = null;
    };
  }, [game, seed, engine, evolution, index, move]);

  async function study() {
    if (busy) return;
    controls.current.pause();
    setBusy('opening');
    setError('');
    try {
      const {result}=await api.editorAction('study_opening',{gameId:game.id,requireReplay:true},sessionId);
      if (!result.ok) throw new Error(result.error);
      if (game.updatedAt!==result.sourceVersion) throw new Error('原作已更新，请重新开始对比');
      if (result.replayId!==evolution.replayId) throw new Error('录制已更新，请重新查看回放。');
      onStudy(result.opening);
    } catch (err) { setError(tr(err.message)); }
    finally { setBusy(''); }
  }

  async function save(key) {
    if (busy || saved[draftKey(key)]) return;
    controls.current.pause();
    setBusy(key);
    setError('');
    try {
      const { game: draft } = await api.saveVariant(game, key, evolution?.steps[key]);
      setSaved(s => ({ ...s, [draftKey(key)]: draft.name }));
      onSaved();
    } catch (err) { setError(err.message); }
    finally { setBusy(''); }
  }

  const live = view?.mode === 'live';
  const actions = actionsFor(game.genre);
  const labels = {...actionLabels,shoot:engine.actionLabel || actionLabels.shoot};
  return (
    <div className="trial-stage" ref={stage} tabIndex={-1}>
      <p>{tr('《{name}》 · 三路共享操作和种子，只有{field}不同。',{name:game.name,field:tr(view?.results[0].label) || '…'})}</p>
      {evolution && <div className="evolution-note">
        <div className="round-picker" role="group" aria-label={tr("选择实玩回放")}>
          {evolution.rounds.map((r,i) => <button key={r.seed} aria-pressed={index === i}
            onClick={() => { setPreviewMove(false); setIndex(i); }}>{tr("第")} {i + 1} {tr("局")}</button>)}
        </div>
        <b>{edited ? tr("已接管 · 当前操作已改变") : move ? tr("试演中 · 原录制已保留") : tr('你的操作 · {n} 帧',{n:round.frames})}</b>
        <span>{tr("每局试算")} {evolution.candidates} {tr("档，先减少退步，再争取更多改善。")}</span>
        {evolution.landingIssue && <span>{tr(evolution.landingIssue)}</span>}
        {!edited && !move && !round.better.length && !evolution.landings && <span>{tr("这局没有分支超过原版。")}</span>}
      </div>}
      {evolution?.campaign && evolution.replayId && <div className="trial-combination">
        <div><strong>{tr('战役导演')}</strong>
          <span>{tr('已验证 {n} 个场景的首访与重访。',{n:evolution.campaign.scenes.length})}
            {evolution.campaign.repairs && ' · '+tr('合并落点')+' × '+evolution.campaign.repairs.length}</span>
        </div>
        <button className="btn-primary" disabled={!!busy || !onCampaign} onClick={onCampaign}>{tr('从实玩编排战役')} →</button>
      </div>}
      {evolution?.combination && evolution.replayId && <div className="trial-combination">
        <div><strong>{tr('合并实玩改动')}</strong>
          <span>{tr('合并 {n} 个落点和一条规则，减少 {saved} 次失误。',{n:evolution.combination.repairIds.length,saved:evolution.combination.saved})}</span>
        </div>
        <button className="btn-primary" disabled={!!busy} onClick={onCombine}>{tr('预览组合')} →</button>
      </div>}
      {advice && <section className="play-coach" aria-label={tr("GenPlay 实玩建议")}>
        <div>
          <strong>GenPlay · {advice.move ? tr("一招之差") : tr("下一局怎么试")}</strong>
          <span>{advice.text}</span>
          <p>{advice.next}</p>
        </div>
        {evolution.replayId && evolution.landings?.length>0 && <button className="btn-primary" disabled={!!busy} onClick={onLayout}>
          {tr('从实玩修复落点')}
        </button>}
        {evolution.replayId && (evolution.sprint || evolution.boardStudy) && <button className="btn-primary" disabled={!!busy} onClick={onLayout}>
          {tr(evolution.boardStudy?'从实玩生成关卡':'从实玩生成赛道')}
        </button>}
        {evolution.replayId && evolution.canCompose && <button className="btn-primary" disabled={!!busy} onClick={onBranch}>
          {tr(evolution.branches?.length?'从实玩生成分支':'编排实玩规则')}
        </button>}
        {evolution.replayId && evolution.canStudyOpening && <button className="btn-primary" disabled={!!busy} onClick={study}>
          {tr(busy==='opening'?'试算中…':'按实玩优化开局')}
        </button>}
        {advice.move && <button className="btn-ghost" aria-pressed={previewMove}
          onClick={() => { setIndex(advice.move.index); setPreviewMove(!previewMove); }}>
          {move ? tr("恢复录制") : tr("试这一招")}
        </button>}
        {evolution.echo && <button className="btn-ghost" disabled={!!busy}
          onClick={() => onEcho(evolution.echo)}>{tr("♫ 试演回声航路 ·")} {evolution.echo.tracks.length} {tr("章")}</button>}
      </section>}
      <div className="trial-lanes">
        {[0, 1, 2].map(i => {
          const r = view?.results[i];
          const stats = evolution?.stability[r?.key];
          const recommended = !edited && !move && r && advice?.pick === r.key;
          return <article key={i} className={recommended ? 'trial-pick' : undefined}>
            <h3><span>{tr(r?.title)}</span><b>{tr(r?.label)} {r?.value}</b></h3>
            <canvas ref={c => { canvases.current[i] = c; }} width="640" height="400" aria-label={tr(r?.title)} />
            {r && <>
              <div className="trial-stats"><strong>{r.score} {tr("分")}</strong>
                <span>{tr(r.status)} · {(r.frame / 60).toFixed(2)} s</span></div>
              {move && !edited && i === 0 && <div className="record-result">
                {tr("原录制")} {round.results[0].score} {tr("分 ·")} {round.results[0].status}
                <b>{tr("试演终点")} {move.after.score} {tr("分 ·")} {move.after.status}</b>
              </div>}
              {evolution && !move && !edited && <div className="record-result">
                {recommended && <b>{tr("本组推荐 ·")} {stats.improved} {tr("局改善，零退步")}</b>}
                {tr("录制终点 ·")} {round.results[i].score} {tr("分 ·")} {round.results[i].status}
                {stats && <b>{i === 1 ? '−' : '+'}{stats.amount}% · {describeChange(round.results[i],round.results[0])}</b>}
                {stats && evolution.rounds.length > 1 && <div className="round-tally">
                  <span>{tr("改善")} {stats.improved}</span><span>{tr("持平")} {stats.same}</span><span>{tr("退步")} {stats.worse}</span>
                </div>}
              </div>}
              {i === 0 ? <div className="trial-origin">{tr("原作保持不变")}</div>
                : <button disabled={!!busy || !!saved[draftKey(r.key)]} onClick={() => save(r.key)}>
                  {saved[draftKey(r.key)] ? tr("✓ 已存入作品库") : busy === r.key ? tr("保存中…") : tr("另存为新草稿")}
                </button>}
            </>}
          </article>;
        })}
      </div>
      {view && <>
        <div className="trial-time">
          <b>{live ? tr("正在接管") : view.mode === 'replay' ? tr("同步回放") : tr("已暂停")}</b>
          {move && !edited && <button className="btn-ghost btn-sm" onClick={() => controls.current.seek(move.frame - 1)}>
            {tr("回到出招前 · 第")} {move.frame - 1} {tr("帧")}
          </button>}
          <span>{tr("第")} {view.frame} {tr("帧 ·")} {(view.frame / 60).toFixed(2)} / {((live ? trialFrames : view.length) / 60).toFixed(2)} s</span>
          <button className="btn-ghost btn-sm" disabled={!view.pivot} onClick={() => controls.current.seek(view.pivot)}>
            {view.pivot ? tr('首次分歧 · {n} 帧 ↗',{n:view.pivot}) : tr("分数与胜负一致")}
          </button>
        </div>
        <input aria-label={tr("回放帧")} type="range" min="0" max={view.length} step="1" value={view.frame}
          onChange={e => controls.current.seek(+e.target.value)} />
        <div className="trial-actions">
          <button className="btn-ghost" onClick={() => view.mode === 'paused' ? controls.current.play('replay') : controls.current.pause()}>
            {view.mode !== 'paused' ? tr("暂停") : view.frame === view.length ? tr("从头回放") : tr("继续回放")}
          </button>
          <button className="btn-primary" disabled={live} onClick={() => controls.current.play('live')}>
            {live ? tr("接管中") : view.ended ? tr("从头接管") : tr("从这里接管")}
          </button>
          <button className="btn-ghost" disabled={!!busy} onClick={() => onRecord(seed)}>
            {!evolution ? tr("录一局") : evolution.rounds.length === maxRounds ? tr("清空回放，另录一组") : tr('录第 {n} 局',{n:evolution.rounds.length+1})}
          </button>
          {!evolution && <button className="btn-ghost" onClick={() => setDemoSeed(s => (s + 1) >>> 0)}>{tr("换一局 · #")}{seed}</button>}
          <div className="trial-pad">
            {actions.filter(a => labels[a]).map(action =>
              <button key={action} aria-label={tr(labels[action])}
                onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); controls.current.press(action); }}
                onLostPointerCapture={() => controls.current.release(action)}
                onPointerUp={() => controls.current.release(action)}
                onPointerCancel={() => controls.current.release(action)}>{tr(labels[action])}</button>)}
          </div>
        </div>
        <p>{move ? tr("试演只改变这段操作，不影响本组统计和草稿。") : tr(engine.hint) + '。接管后用新操作替换后续回放。'}
          {evolution && '种子 ' + seed + ' · 在聊天中问「下一局怎么试」查看建议。'}
          {evolution && (evolution.echo ? tr("输入「回声航路」可重新试演乐谱。") : tr("每局至少录满 1 秒才能织成回声航路。"))}</p>
      </>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
