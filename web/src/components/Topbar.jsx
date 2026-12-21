import { LanguagePicker, useI18n } from '../i18n/Language.jsx';
import {Icon, Mark} from './Icons.jsx';
import SessionHistory from './SessionHistory.jsx';

const pages=[['home','create','创作'],['discover','compass','发现'],['library','folder','我的作品']];
export default function Topbar({page,go,layout,setLayout,openCommands,launch,sessionId,busy,reset}){
  const tr = useI18n();
  return <header className="gp-top">
    <button className="gp-logo" onClick={()=>go('home')} aria-label={tr("GenPlay 首页")}><Mark/>GenPlay</button>
    <nav aria-label={tr("主导航")}>{pages.map(([key,icon,label])=>
      <button key={key} aria-current={page===key?'page':undefined} onClick={()=>go(key)}><Icon name={icon}/>{tr(label)}</button>
    )}</nav>
    <div className="gp-spacer"/>
    {page==='work' && <div className="gp-layout">{[['chat','chat','对话'],['split','panel','双栏'],['studio','monitor','工坊']].map(([id,icon,title])=>
      <button key={id} className={'gp-icon-btn gp-layout-'+id} aria-label={tr(title)} title={tr(title)} aria-pressed={layout===id} onClick={()=>setLayout(id)}><Icon name={icon}/></button>)}</div>}
    {page==='work' ? <button className="gp-icon-btn gp-commands" title={tr("命令面板 ⌘ K")} onClick={openCommands}><Icon name="search"/></button> :
      <button className="gp-work-link" aria-label={tr("创作工坊")} onClick={()=>go('work')}><Icon name="panel" size={17}/><span>{busy?tr("创作中…"):tr("创作工坊")}</span></button>}
    <div className="gp-divider"/>
    <LanguagePicker/>
    <SessionHistory currentSessionId={sessionId} disabled={busy} onLoadSession={sid=>launch({sid})} onDeleteSession={sid=>{if(sid===sessionId)reset();}}/>
    <button className="gp-avatar" title={tr("创作画像")} aria-label={tr("创作画像")} onClick={()=>go('profile')}>
      <svg viewBox="0 0 20 20" shapeRendering="crispEdges" aria-hidden="true">
        <path fill="#572911" d="M3 4h3v1h1v1h6V5h1V4h3v6h1v6h-2v2H4v-2H2v-6h1z"/>
        <path fill="#feeacc" d="M4 5h1v1h1v1h8V6h1V5h1v6h1v4h-2v2H5v-2H3v-4h1z"/>
        <path fill="#ff9b54" d="M4 5h1v1h1v1h4v2H8v1H6v1H4zm10 2h2v3h-2z"/>
        <path fill="#2d1a0e" d="M6 11h2v2H6zm6 0h2v2h-2zm-3 2h2v1H9z"/><path stroke="#ff9793" d="M4 14h3m6 0h3"/>
      </svg>
    </button>
  </header>;
}
