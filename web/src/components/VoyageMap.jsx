import { useI18n } from '../i18n/Language.jsx';
import { weaveBranch, weaveGates, weaveMaxBranches, weaveSkies } from '../gameplay/weave.js';

export default function VoyageMap({ chapters, index, currentChapter, choose, revise, library = [], game, onSelectGame }) {
  const tr = useI18n();
  const current = chapters[index];
  const children = chapters.filter(c => c.parent === index);
  const gates = Object.keys(weaveGates).filter(gate => !children.some(c => c.gate === gate));
  const origin = game.meta?.weaveOrigin;
  const versions = library.filter(g => g.meta?.weaveOrigin?.id === game.id);
  function rename(change) {
    revise(chapters.map((c,i) => i === index ? { ...c,...change } : c), index);
  }
  function removeLeaf() {
    const remaining = chapters.filter((_, i) => i !== index)
      .map(c => c.parent > index ? { ...c, parent:c.parent-1 } : c);
    revise(remaining, current.parent);
  }
  function draw(i, depth) {
    const chapter = chapters[i];
    const [,night,horizon,mint] = weaveSkies[chapter.spec.sky];
    return <div key={i}>
      <button type="button" className="voyage-station" aria-pressed={index === i} onClick={() => choose(i)}
          style={{ paddingLeft: 8 + Math.min(4,depth)*10 }}>
        <svg viewBox="0 0 100 78" aria-hidden="true" style={{ background:'linear-gradient('+night+','+horizon+')' }}>
          <polyline points={chapter.spec.route.map(([x,y]) => [x,y*.8].join(',')).join(' ')} stroke={mint} strokeWidth="2" fill="none" />
          {chapter.spec.route.map(([x,y],k) => <circle key={k} cx={x} cy={y*.8} r="3.5" fill={mint} />)}
        </svg>
        <span><small>{i ? (chapter.parent ? chapters[chapter.parent].title : tr('出发港')) + ' → ' + tr(weaveGates[chapter.gate]) : tr("起点")}</small>
          <b>{i ? chapter.title || tr("未命名") : tr("出发港")} {currentChapter === i ? tr(" · 正在游玩") : ''}</b></span>
        <small>{chapter.spec.tempo} BPM</small>
      </button>
      {chapters.map((c,k) => c.parent === i && draw(k,depth+1))}
    </div>;
  }
  return <>
    {(origin || versions.length > 0) && <div className="weave-row">
      {origin && <button disabled={!library.some(g => g.id === origin.id)} onClick={() => onSelectGame(origin.id)}>{tr("← 原作 ·")} {origin.name}</button>}
      {versions.map(g => <button key={g.id} onClick={() => onSelectGame(g.id)}>{tr("分支 ·")} {g.name} →</button>)}
    </div>}
    <div className="weave-row"><strong>{tr("航路图 ·")} {chapters.length} {tr("章")}</strong>
      {index > 0 && !children.length && <button onClick={removeLeaf}>{tr("移除本章")}</button>}
    </div>
    <nav className="voyage-tree" aria-label={tr("切换编排章节")}>{draw(0,0)}</nav>
    {index > 0 && <>
      <label>{tr("章节名")}<input value={current.title} maxLength={12} onChange={e => rename({ title:e.target.value })} /></label>
      <label>{tr("小灯的开场白")}<input value={current.line} maxLength={22} onChange={e => rename({ line:e.target.value })} /></label>
    </>}
    {chapters.length <= weaveMaxBranches && gates.length > 0 && current.spec.route.length >= 3 &&
      <div className="weave-row">{tr("从本章续写")}
        {gates.map(gate => <button key={gate} onClick={() =>
          revise([...chapters, weaveBranch(current.spec,index,gate)], chapters.length)}>＋ {tr(weaveGates[gate])}</button>)}
      </div>}
    <p>{tr("触碰白色信标后获胜，优先前往信标分支。没有对应后续时，获胜回到出发港，遇险重试本章。")}</p>
  </>;
}
