import { melodyRoute, missingMarks } from '../../../shared/weaveScore.js';
import { useI18n } from '../i18n/Language.jsx';
import { useEffect, useRef, useState } from 'react';
import SailingCard from './SailingCard.jsx';
import VoyageMap from './VoyageMap.jsx';
import { weaveNotes, weaveMarks, weaveChapters, weaveGoals, weaveVoices, weaveSkies, weaveTriggers, weaveEffects, weaveNote, weaveMotion } from '../gameplay/weave.js';
import { createAudioRuntime } from '../gameplay/audio.js';
import { api } from '../services/api.js';
import '../styles/weave.css';

function Choice({ label, choices, value, change }) {
  const tr = useI18n();
  return <label>{tr(label)}
    <select value={value} onChange={e => change(e.target.value)}>
      {Object.entries(choices).map(([key, text]) =>
        <option key={key} value={key}>{tr(Array.isArray(text) ? text[0] : text)}</option>)}
    </select>
  </label>;
}

export default function WeavePanel({ game, library, currentChapter, sailing, journey, onTry, sessionId, onSelectGame, onGamesChange, suspended }) {
  const tr = useI18n();
  const [timeline, setTimeline] = useState(() => ({
    past: [], future: [], index: 0,
    chapters: weaveChapters(game.config) || weaveChapters({ weave:game.config?.weave }),
  }));
  const { chapters, index, past, future } = timeline;
  const spec = chapters[index].spec;
  const missing = missingMarks(chapters.flatMap(c=>c.spec.rules));
  const invalid = chapters.findIndex(c => c.spec.route.length < 3 || !c.title.trim());
  const config = { weave:chapters[0].spec, voyage:chapters.slice(1) };
  const [name, setName] = useState(() => game.name.slice(0,48) + ' · '+ tr('新航路'));
  const [selected, setSelected] = useState(null);
  const [notes,setNotes] = useState('');
  const melody = melodyRoute(notes);
  const [playing, setPlaying] = useState(-1);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  const audio = useRef(null);
  const timers = useRef([]);
  const { route, rules, tempo } = spec;
  const [, top, bottom, accent, highlight] = weaveSkies[spec.sky];

  function stop() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    audio.current?.stop();
    setPlaying(-1);
  }
  useEffect(() => () => {
    timers.current.forEach(clearTimeout);
    audio.current?.dispose();
  }, []);
  useEffect(() => { if (suspended) stop(); }, [suspended]);

  function listen() {
    if (playing !== -1) return stop();
    audio.current ??= createAudioRuntime();
    if (!audio.current.unlock()) return setError(tr("此浏览器无法试听"));
    const seconds = 60 / tempo;
    route.forEach(([,y], i) => {
      audio.current.playNote(weaveNote(y), spec.voice, false, i*seconds);
      timers.current.push(setTimeout(() => setPlaying(i), i*seconds*1000));
    });
    timers.current.push(setTimeout(() => setPlaying(-1), route.length*seconds*1000));
  }
  function choose(i) {
    stop();
    setSelected(null);
    setNotes('');
    setTimeline({ ...timeline, index:i });
  }
  function revise(next, i, history) {
    stop();
    setError('');
    setSaved(null);
    setTimeline({ chapters:next, index:i, ...(history || {
      past:[...past.slice(-39), { chapters,index }], future:[],
    }) });
    setSelected(null);
  }
  function edit(change) {
    revise(chapters.map((c,i) => i === index ? { ...c, spec:{ ...spec, ...change } } : c), index);
  }
  function travel(back) {
    const entry = (back ? past : future).at(-1);
    revise(entry.chapters,entry.index,back
      ? { past:past.slice(0,-1), future:[...future,{ chapters,index }] }
      : { future:future.slice(0,-1), past:[...past,{ chapters,index }] });
  }
  function place(e) {
    if (selected == null && route.length >= 12) return;
    const box = e.currentTarget.getBoundingClientRect();
    const point = [Math.round((e.clientX-box.left)*100/box.width), Math.round((e.clientY-box.top)*100/box.height)];
    point[0] = Math.min(94, Math.max(6, point[0]));
    point[1] = Math.min(82, Math.max(15, point[1]));
    const next = [...route];
    next[selected ?? next.length] = point;
    edit({ route: next });
  }
  function changeRule(index, patch) {
    edit({ rules: rules.map((rule,i) => i === index ? { ...rule, ...patch } : rule) });
  }
  async function save() {
    stop();
    setSaving(true);
    setError('');
    try {
      const { result } = await api.editorAction('weave_world', {
        ...config.weave, voyage:config.voyage, sourceId:game.id, sourceVersion:game.updatedAt, name:name.trim(),
        brief: chapters.length + ' 章 · ' + weaveGoals[config.weave.goal] + ' · ' + config.weave.tempo + ' BPM',
      }, sessionId);
      if (!result?.gameId) throw new Error(result?.error || tr("创建失败"));
      setSaved(result.gameId);
      onGamesChange?.();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  return <details className="weave" open={game.genre === 'weave'} onToggle={e => { if (!e.currentTarget.open) stop(); }}>
    <summary>{tr("✦ 织境 · 用这局做下一关")} <span>{journey.count ? tr('{n} 个轨迹点',{n:journey.count}) : tr("自由编排")}</span></summary>
    <fieldset disabled={saving}>
      {game.genre === 'weave' && <SailingCard key={String(game.updatedAt)+'/'+sailing?.round}
        {...{game,sailing,chapters,revise}} preview={(draft,i,interval)=>{ stop(); onTry(draft,i,interval); }} />}
      <VoyageMap {...{ chapters,index,currentChapter,choose,revise,library,game,onSelectGame }} />
      <div className="weave-row"><strong>{tr("编辑 ·")} {index ? chapters[index].title : tr('出发港')}</strong>
        <button disabled={!past.length} onClick={() => travel(true)}>{tr("↶ 撤销")}</button>
        <button disabled={!future.length} onClick={() => travel(false)}>{tr("↷ 重做")}</button>
      </div>
      {journey.route ? <>
        <p>{tr("本局路线提取出")} {journey.route.length} {tr("个星点，")}{journey.turns} {tr("次急转 →")} {tr(weaveGoals[journey.goal])}{tr("。移动节奏 →")} {journey.tempo} BPM。</p>
        <button onClick={() => {
          const { route, tempo, rules, goal } = journey;
          edit({ route, tempo, rules, goal });
        }}>{tr("用本局路线和规则")}</button>
      </> : <p>{tr("移动角色或在支持点击的画布中选取 3 个不同位置，也可以直接在下方绘制航路。")}</p>}
      <div className="weave-row">
        <strong>{tr("星点乐谱 ·")} {route.length}/12</strong>
        <button disabled={!route.length} onClick={listen}>{playing < 0 ? tr("♫ 试听") : tr("停止")}</button>
        <button disabled={!route.length} onClick={() => edit({ route: route.filter((_,i) => i !== (selected ?? route.length-1)) })}>{selected == null ? tr("撤回末点") : tr("移除选点")}</button>
      </div>
      <label className="weave-row">{tr('旋律')}
        <input value={notes} placeholder="C4 E4 G4 C5" maxLength={60} onChange={e=>setNotes(e.target.value)}/>
        <button type="button" disabled={!melody} onClick={()=>{edit({route:melody});setNotes('');}}>{tr('用音符绘制航路')}</button>
      </label>
      {notes && !melody && <small>{tr('输入 3 至 12 个音符')} · {weaveNotes.join(' ')}</small>}
      <svg viewBox="0 0 640 400" onClick={place} aria-label={tr("航路编辑区")} style={{ background: 'linear-gradient('+top+','+bottom+')' }}>
        {Array.from({ length: 8 }, (_,i) => <path key={i} d={'M0 '+(60+i*40)+'h640'} stroke="#ffffff24" />)}
        <polyline fill="none" stroke={accent} strokeWidth="2.5" strokeDasharray="7 6"
          points={route.map(([x,y]) => [6.4*x,4*y].join(',')).join(' ')} />
        {route.map(([x,y],i) => <g key={i} transform={'translate('+x*6.4+' '+y*4+')'}
            onClick={e => { e.stopPropagation(); setSelected(selected === i ? null : i); }}>
          {(selected === i || playing === i) && <circle r="26" stroke={highlight} strokeWidth="4" fill="none" />}
          <circle r="18" fill={selected === i || playing === i ? highlight : accent} />
          <text textAnchor="middle" fill={top} fontSize="20" fontWeight="700" y="7">{i+1}</text>
          <text textAnchor="middle" fill="white" fontSize="21" y="48">{weaveNote(y)}</text>
        </g>)}
      </svg>
      <p>{selected != null ? '点击空白处移动第 '+(selected+1)+' 个星点。' : tr("点击空白处加点，选中星点后可移动或删除。位置越高，音调越高。")}</p>
      <div className="weave-choices">
        <Choice label={tr("天空")} choices={weaveSkies} value={spec.sky} change={sky => edit({ sky })} />
        <Choice label={tr("点亮动画")} choices={weaveMotion} value={spec.motion} change={motion => edit({ motion })} />
        <Choice label={tr("音色")} choices={weaveVoices} value={spec.voice} change={voice => edit({ voice })} />
        <Choice label={tr("胜利条件")} choices={weaveGoals} value={spec.goal} change={goal => edit({ goal })} />
      </div>
      <label className="weave-row">{tr("节奏 ·")} {tempo} BPM
        <input type="range" min="60" max="160" value={tempo} onChange={e => edit({ tempo: Number(e.target.value) })} />
      </label>
      <div className="weave-row"><strong>{tr("事件规则 ·")} {rules.length}/5</strong>
        <button disabled={rules.length >= 5} onClick={() => edit({ rules: [...rules, { when: 'beat', then: 'clear' }] })}>{tr("＋ 规则")}</button>
      </div>
      {rules.length>0 && <p>{tr('印记在本局结束时保存，从下局起生效。')}</p>}
      {rules.map((rule,i) => <div className="weave-event" key={i}>
        <div className="weave-rule">
        <Choice label={tr("当")} choices={weaveTriggers} value={rule.when} change={when => changeRule(i,{ when })} />
        <Choice label={tr("就")} choices={weaveEffects} value={rule.then} change={then => changeRule(i,{ then })} />
        <button aria-label={tr('删除规则 {n}',{n:i+1})} onClick={() => edit({ rules: rules.filter((_,j) => j !== i) })}>×</button>
        </div>
        <div className="weave-choices">
          <Choice label="前两拍内" choices={{'':'无',...weaveTriggers}} value={rule.after || ''} change={after=>changeRule(i,{after:after || undefined})}/>
          <Choice label="需要印记" choices={{'':'无',...weaveMarks}} value={rule.requires || ''} change={requires=>changeRule(i,{requires:requires || undefined})}/>
          <Choice label="留下印记" choices={{'':'无',...weaveMarks}} value={rule.remember || ''} change={remember=>changeRule(i,{remember:remember || undefined})}/>
          <Choice label="切换天空" choices={{'':'无',...weaveSkies}} value={rule.sky || ''} change={sky=>changeRule(i,{sky:sky || undefined})}/>
        </div>
        <div className="weave-layers">
          <label>{tr("触发间隔")}<select value={rule.every || 1} onChange={e=>changeRule(i,{every:Number(e.target.value)})}>
            {[1,2,3,4,5,6,7,8].map(n=><option key={n} value={n}>{tr('每 {n} 次',{n})}</option>)}
          </select></label>
          <Choice label="叠加音色" choices={{'':'无',...weaveVoices}} value={rule.voice || ''} change={voice=>changeRule(i,{voice:voice || undefined})} />
          <Choice label="叠加动画" choices={{'':'无',...weaveMotion}} value={rule.motion || ''} change={motion=>changeRule(i,{motion:motion || undefined})} />
        </div>
      </div>)}
      {error && <p role="alert">{error}</p>}
      {missing.length>0 && <p role="alert">{tr('缺少印记来源')} · {missing.map(key=>tr(weaveMarks[key])).join(' · ')}</p>}
      {invalid >= 0 && <button onClick={() => choose(invalid)}>{tr("第")} {invalid+1} {tr("章需要名称和至少 3 个星点 · 前往修改")}</button>}
      <button disabled={invalid >= 0} onClick={() => { stop(); onTry(config,index); }}>{tr("▷ 从本章开始试演")}</button>
      <button disabled={invalid >= 0} onClick={()=>{stop();onTry(config,0,60);}}>{tr('从起点连演两局')}</button>
      <label>{tr("新草稿名称")}<input maxLength={60} value={name} onChange={e => { setName(e.target.value); setSaved(null); }} /></label>
      {saved ? <button className="weave-save" onClick={() => onSelectGame(saved)}>{tr("已保存 · 打开新草稿试玩 →")}</button>
        : <button className="weave-save" disabled={invalid >= 0 || missing.length>0 || !name.trim()} onClick={save}>{saving ? tr("保存中…") : tr('另存为织境草稿 · {n} 章',{n:chapters.length})}</button>}
      <p>{tr("原作保持不变。每局结束后，小灯的经历会保存在本机，按作品分别记录。")}</p>
    </fieldset>
  </details>;
}
