import { useMemo, useState } from 'react';
import { useI18n } from '../i18n/Language.jsx';
import { weaveGates, weaveSkies, weaveVoices, weaveMotion } from '../gameplay/weave.js';
import { directChapters } from '../../../agent/core/worldDirector.js';
import { readSailings, writeSailings } from '../gameplay/chapterEvolution.js';

export default function SailingCard({game,sailing,chapters,revise,preview}) {
  const tr = useI18n();
  const [pinned,setPinned] = useState(()=>readSailings(game));
  const [selected,select] = useState(null);
  const [error,setError] = useState(false);
  const runs = sailing ? [...pinned.filter(r=>r.round !== sailing.round),sailing] : pinned;
  const run = runs.find(r=>r.round === selected) || runs.at(-1);
  const [branch,choose] = useState(null);
  const result = useMemo(()=>run && directChapters(chapters,run,pinned),[chapters,run,pinned]);
  if (!run) return null;
  const saved = pinned.some(r=>r.round === run.round);
  if (!result) return <div className="weave-row">
    <span>{tr('原航路已更改')}</span>
    {saved && <button onClick={remember}>{tr('忘记这局')}</button>}
    {runs.length > 1 && <button onClick={()=>select(runs[(runs.indexOf(run)+1)%runs.length].round)}>{tr('选择航行')}</button>}
  </div>;
  const {options,sample,full} = result;
  const option = options.find(o=>o.key===branch && selected===run.round) || options[0];
  const {chapter,wins,hits,unlocked} = option;
  const {spec,parent,gate} = chapter;
  const {route,tempo,sky,voice,motion} = spec;
  const [,top,bottom,ink,glow] = weaveSkies[sky];

  const title = tr(chapter.title);
  const next = {...chapter,title,line:tr(option.greeting)};
  const added = chapters[parent].gate === gate && JSON.stringify(chapters[parent].spec) === JSON.stringify(spec);
  function remember() {
    const list = saved ? pinned.filter(r=>r.round !== run.round) : [...pinned,run].slice(-6);
    const ok = writeSailings(game,list);
    setError(!ok);
    if (ok) setPinned(list);
  }
  return <section className="sailing-card">
    <div className="weave-row">
      <strong>✦ {tr('实玩续章')}</strong>
      {runs.length > 1 && <select aria-label={tr('选择航行')} value={run.round} onChange={e=>{choose(null);select(Number(e.target.value));}}>
        {[...runs].reverse().map(r=><option key={r.round} value={r.round}>{tr('第 {n} 局',{n:r.round})}</option>)}
      </select>}
      <button aria-pressed={saved} onClick={remember}>{saved ? tr('忘记这局') : tr('记住这局')}</button>
    </div>
    <p>{tr('点亮 {stars} · 冲刺 {dashes} · 受击 {hits}',{stars:run.lights,dashes:run.dashes,hits:run.hits})}</p>
    <div className="sailing-options">
      {options.map((item,i)=><button key={item.key} type="button" aria-pressed={option===item}
        onClick={()=>{select(run.round);choose(item.key);}}>
        {i===0 && item.wins===2 && item.unlocked ? '✦ ' : ''}{tr(item.chapter.title)}
      </button>)}
    </div>
    <small>{tr('Agent 试跑 9 条路线，分别连续试演两局。星标为推荐。')}</small>
    <div className="sailing-score">
      <svg viewBox="0 0 160 100" aria-hidden="true" style={{background:'linear-gradient('+top+','+bottom+')'}}>
        <polyline points={route.map(([x,y])=>[x*1.6,y].join(',')).join(' ')} stroke={ink} strokeWidth="1.5" strokeDasharray="3 3" fill="none"/>
        {route.map(([x,y],i)=><circle key={i} cx={x*1.6} cy={y} r={i ? 3 : 5} fill={i ? ink : glow}/>)}
      </svg>
      <div>
        <small>{parent ? chapters[parent].title : tr('出发港')} · {tr(weaveGates[gate])}</small>
        <h4>{title} <small>{tempo} BPM</small></h4>
        <span>{tr(weaveSkies[sky][0])} · {tr(weaveVoices[voice])} · {tr(weaveMotion[motion])}</span>
      </div>
    </div>
    <p>{tr(chapter.line)}</p>
    <small aria-live="polite">{tr('独立试演 · 归港 {wins}/2 · 受击 {hits}',{wins,hits})}
      {' · '}{tr(unlocked ? '重访生效' : '重访未触发')}</small>
    <div className="weave-row">
      <button onClick={()=>preview({weave:spec},0,result.interval)}>{tr('观看双局试演')}</button>
      <button onClick={()=>preview({weave:spec},0)}>▷ {tr('试演续章')}</button>
      <button className="weave-save" disabled={added || full} onClick={()=>revise([...chapters,next],chapters.length)}>
        {added ? tr('已加入') : full ? tr('航路图已满') : tr('加入航路图')}
      </button>
    </div>
    <small>{tr('依据本章 {n} 局生成。仅在本机记住所选摘要，最多 6 局。',{n:sample})}</small>
    {error && <p role="alert">{tr('本机存储不可用')}</p>}
  </section>;
}
