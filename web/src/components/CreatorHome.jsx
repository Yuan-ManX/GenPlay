import { useI18n } from '../i18n/Language.jsx';
import { studioLink } from '../i18n/locale.js';
import {useEffect, useRef, useState} from 'react';
import {getTemplate} from '../../../agent/templates/gameTemplates.js';
import {listGenres} from '../gameplay/registry.js';
import {api} from '../services/api.js';
import {Icon, PixelStar} from './Icons.jsx';
import GamePreview from './GamePreview.jsx';
import CommunityPanel from './CommunityPanel.jsx';
import ProfilePanel from './ProfilePanel.jsx';
import LibraryPanel from './LibraryPanel.jsx';

import {catalog} from '../art/catalog.js';

const suggestions=[['game','像素冒险',2],['send','太空射击',3],['sprout','模拟经营',4],['music','音乐节奏',7]];
const swatches={
  像素复古:['#fc5603','#00d9ff','#ffeb00'], 赛博朋克:['#0ff0fc','#ff2a6d','#01012b'],
  樱花物语:['#ffb7c5','#ffd6e0','#c96b8a'], 黄金街机:['#ff0080','#00ffea','#faff00'],
  日落狂想:['#ff512f','#f09819','#dd2476'], 深海秘境:['#00c9ff','#0575e6','#00f260'],
  绿林深处:['#134e5e','#71b280','#a8e063'],
};
const styles=Object.keys(swatches);
const genreNames={adventure:'冒险', racing:'赛车', simulation:'模拟经营', roguelike:'肉鸽', sandbox:'沙盒模拟'};
const genres=listGenres().map(({key,label})=>genreNames[key]||label);
const groups=['全部','动作','冒险','休闲','益智','模拟'];

function useDismiss(ref, close) {
  useEffect(()=>{
    if (!close) return;
    const outside=e=>{ if (!ref.current?.contains(e.target)) close(); };
    const key=e=>{ if(e.key==='Escape') close(); };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[ref,close]);
}

function Composer({launch, busy}) {
  const tr = useI18n();
  const [seed,setSeed]=useState(()=>{
    const genre = studioLink().get('game');
    return catalog.find(item => item.genre === genre) ?? null;
  });
  useEffect(()=>{
    if (location.hash.startsWith('#/create?')) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
  },[]);
  const [draft,setText]=useState('');
  const text = seed ? tr(seed.prompt) : draft;
  const [before,after]=tr('今天，想做什么{game}？').split('{game}');
  const [menu,setMenu]=useState(null);
  const [genre,setGenre]=useState('');
  const [style,setStyle]=useState('');
  const [plan,setPlan]=useState(false);
  const toolbar=useRef(null);
  const field=useRef(null);
  useDismiss(toolbar,menu && (()=>setMenu(null)));
  function suggest(item){
    setMenu(null); setGenre(''); setSeed(item);
    field.current.focus();
  }
  function choose(key,icon,label,values,chosen,select){
    const open=menu===key;
    return <div className={'gp-choice gp-choice-'+key}>
      <button aria-expanded={open} aria-label={chosen ? tr(label)+' · '+tr(chosen) : tr(label)} title={tr(chosen||label)} type="button" onClick={()=>setMenu(open?null:key)} className={chosen?'chosen':''}>
        <Icon name={icon} size={17}/><span>{tr(chosen||label)}</span><Icon name="down" size={13}/>
      </button>
      {open && <div className="gp-options">
        {values.map(value=><button key={value} type="button" aria-pressed={value===chosen} onClick={()=>{
          select(value);setMenu(null);field.current.focus();
        }}>
          {swatches[value] && <span aria-hidden="true" className="gp-swatches">{swatches[value].map(color=><i key={color} style={{background:color}}/>)}</span>}
          {tr(value||"自动选择")}{value===chosen && <Icon name="check" size={15}/>}</button>)}
      </div>}
    </div>;
  }
  const submit=e=>{
    e.preventDefault();
    if (!text.trim() || busy) return field.current.focus();
    let request=seed ? seed.prompt.replace(seed.name,tr(seed.name)) : text.trim();
    if(genre) {
      const idea = seed;
      const detail = idea ? request.slice(request.indexOf('，')+1) : request;
      request='创建一个'+genre+'游戏，'+detail;
    }
    if(style) request+='，然后应用'+style+'主题';
    if(plan) request='创作计划：'+request;
    launch({message:request,display:text.trim()});setSeed(null); setText(''); setGenre(''); setStyle('');setPlan(false);
  };
  return <section className="gp-hero">
    <div className="gp-sky" aria-hidden="true"/>
    <h1><PixelStar/>{before}<span>{tr('游戏')}</span>{after}<PixelStar/></h1>
    <form className="gp-compose" onSubmit={submit}>
      <textarea aria-label={tr("游戏创意")} rows={3} ref={field} value={text} placeholder={tr("描述你的游戏创意，或从下方选择一个灵感开始…")}
        onChange={e=>{setSeed(null);setText(e.target.value);}} onKeyDown={e=>{
          if(e.key==='Enter' && !e.nativeEvent.isComposing && !e.shiftKey) submit(e);
        }}/>
      <div className="gp-tools" ref={toolbar}>
        {choose('genre','game','游戏类型',['',...genres],genre,setGenre)}
        {choose('style','palette','美术风格',['',...styles],style,setStyle)}
        <button type="button" className={'gp-plan-mode'+(plan?' chosen':'')} aria-pressed={plan} title={tr("先规划步骤，确认后再执行")} onClick={()=>{setMenu(null);setPlan(!plan);}}><Icon name="plan" size={17}/><span>{tr("先规划")}</span></button>
        <div className="gp-spacer"/>
        <button type="button" className="gp-random" title={tr("随机灵感")} aria-label={tr("随机灵感")} onClick={()=>{
          const choices=catalog.filter(item=>item!==seed);
          suggest(choices[Math.floor(Math.random()*choices.length)]);
        }}><Icon name="dice" size={21}/></button>
        <button className="gp-send" disabled={busy} title={busy?tr("创作中"):tr("发送 · Enter")} aria-label={tr("发送创意")}><Icon name="up" size={24}/></button>
      </div>
    </form>
    <div className="gp-seeds">{suggestions.map(([icon,label,i])=><button key={label} onClick={()=>{suggest(catalog[i]);if(i===2&&!style)setStyle('像素复古');}}><Icon name={icon} size={15}/>{tr(label)}</button>)}</div>
  </section>;
}

function Preview({item,onClose,openGame,busy}) {
  const tr = useI18n();
  const dialog=useRef(null);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [game]=useState(()=>({name:tr(item.name),genre:item.genre,config:structuredClone(getTemplate(item.genre).config)}));
  useEffect(()=>{
    const el=dialog.current;
    el.showModal();el.querySelector('canvas')?.focus({preventScroll:true});
    return ()=>el.close();
  },[]);
  async function useGame(){
    setSaving(true);
    try{
      const data=await api.applyTemplate(item.genre,{name:tr(item.name)});
      const id=data.game?.id||data.gameId;
      if(!id) throw new Error(data.error || tr('创建失败'));
      onClose();openGame(id);
    }catch(err){setError(err.message);setSaving(false);}
  }
  return <dialog ref={dialog} className="gp-preview" aria-label={tr(item.name)} onCancel={e=>{e.preventDefault();if(!saving)onClose();}}
    onClick={e=>{if(e.target===dialog.current&&!saving)onClose();}}>
    <div><header><Icon name="game"/><strong>{tr(item.name)}</strong><span>{tr(item.tag)}</span><button className="gp-icon-btn" disabled={saving} onClick={onClose} aria-label={tr("关闭试玩")}><Icon name="close"/></button></header>
      <GamePreview game={game}/>
      <footer>{error && <small role="alert">{error}</small>}<button disabled={saving||busy} className="gp-solid" onClick={useGame}><Icon name="wand"/>{saving?tr("创建中…"):busy?tr("创作中…"):tr("用这个模板创作")}</button></footer>
    </div>
  </dialog>;
}

function Gallery({expanded,openGame,busy}){
  const tr = useI18n();
  const [filter,setFilter]=useState('全部');
  const [round,setRound]=useState(0);
  const [keyword,setKeyword]=useState('');
  const [preview,setPreview]=useState(null);
  const [favorites,setFavorites]=useState(()=>{
    try {const f=JSON.parse(localStorage.getItem('gp-favorites'));return Array.isArray(f)?f:[];}catch{return [];}
  });
  function favorite(key) {
    const next=favorites.includes(key)?favorites.filter(x=>x!==key):[...favorites,key];
    setFavorites(next);try{localStorage.setItem('gp-favorites',JSON.stringify(next));}catch{}
  }
  const ordered=[...catalog.slice(round),...catalog.slice(0,round)];
  const selected=ordered.filter(item=>
    (filter==='全部'||filter===item.category||(filter==='收藏'&&favorites.includes(item.genre))) &&
    (!expanded||(tr(item.name)+tr(item.tag)+item.genre+item.name+item.tag).toLowerCase().includes(keyword.trim().toLowerCase())));
  return <section className="gp-gallery">
    <div className="gp-gallery-line">
      <h2><Icon name={expanded?'compass':'create'} size={24}/>{expanded?tr("发现游戏"):tr("灵感广场")}</h2>
      <div className="gp-filters">{[...groups,'收藏'].map(name=>
        <button key={name} aria-pressed={filter===name} onClick={()=>setFilter(name)}>
          {name==='收藏' && <Icon name="heart" size={15}/>}{tr(name)}
        </button>)}</div>
      {expanded ? <label className="gp-search"><Icon name="search"/><input type="search" placeholder={tr("搜索游戏")} value={keyword} onChange={e=>setKeyword(e.target.value)}/></label> :
        <button className="gp-shuffle" onClick={()=>{setFilter('全部');setRound((round+4)%catalog.length);}}><Icon name="refresh" size={16}/>{tr("换一批")}</button>}
    </div>
    <div className="gp-cards" key={filter+round}>
      {selected.slice(0,expanded?12:8).map(item=>
        <article className="gp-cover" key={item.genre}>
          <button className="gp-card-hit" onClick={()=>setPreview(item)} aria-label={tr('试玩 {name}',{name:tr(item.name)})}>
            <div className="gp-picture"><img src={item.src} alt="" draggable={false}/><span className="gp-play"><Icon name="play" size={14} fill/></span></div>
            <div className="gp-caption"><strong>{tr(item.name)}</strong><span>{tr(item.tag)}</span></div>
          </button>
          <button aria-pressed={favorites.includes(item.genre)} title={tr("收藏")} aria-label={tr('收藏 {name}',{name:tr(item.name)})} className="gp-favorite" onClick={()=>favorite(item.genre)}>
            <Icon name="heart" size={18} fill={favorites.includes(item.genre)}/>
          </button>
        </article>
      )}
    </div>
    {!selected.length && <div className="gp-noitems">{filter==='收藏'?tr("点击游戏卡片上的爱心收藏游戏"):tr("没有符合条件的游戏")}</div>}
    {preview && <Preview busy={busy} item={preview} onClose={()=>setPreview(null)} openGame={openGame}/>}
  </section>;
}

export default function CreatorHome({page,launch,busy,openGame,refreshGames}) {
  const tr = useI18n();
  const scroll=useRef(null);
  useEffect(()=>{scroll.current.scrollTop=0;},[page]);
  const [toast,setToast]=useState('');
  useEffect(()=>{if(toast){const t=setTimeout(()=>setToast(''),2600);return ()=>clearTimeout(t);}},[toast]);
  return <div className="gp-home" hidden={page==='work'}>
    <div className="gp-scroll" ref={scroll}>
      <div hidden={page!=='home'}><Composer launch={launch} busy={busy}/></div>
      <div key={page} className={'gp-container gp-page-'+page}>
        {(page==='home'||page==='discover') && <Gallery busy={busy} expanded={page==='discover'} openGame={openGame}/>}
        {page==='discover' && <section className="gp-community"><h2><Icon name="game"/>{tr("社区作品")}</h2>
          <CommunityPanel onPick={card=>{if(card.code)location.hash='/play/'+card.code;}}/></section>}
        {page==='library' && <><div className="gp-page-title"><h2><Icon name="folder"/>{tr("我的作品")}</h2><button disabled={busy} onClick={()=>launch({manual:true})} className="gp-solid"><Icon name="plus"/>{tr("新建游戏")}</button></div>
          <LibraryPanel disabled={busy} selectedGameId={null} onSelectGame={openGame} onGamesChange={refreshGames} flash={setToast}/></>}
        {page==='profile' && <><h2><Icon name="user"/>{tr("创作画像")}</h2><ProfilePanel flash={setToast}/></>}
        {toast&&<div role="status" className="studio-toast">{toast}</div>}
      </div>
    </div>
  </div>;
}
