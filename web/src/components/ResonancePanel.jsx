import { CampaignScope } from './CampaignScope.jsx';
import { practiceStages, scopeStart } from '../gameplay/practice.js';
import { RuleControls } from './RuleControls.jsx';
import { RouteReport } from './RouteReport.jsx';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n/Language.jsx';
import { api } from '../services/api.js';
import { probeResonance } from '../../../agent/core/resonanceProbe.js';
import { withCampaignRule, directResonance, resonanceEvents, resonanceGifts, resonanceSeed } from '../gameplay/resonance.js';

export default function ResonancePanel({game,relay,muted,onTry,onForget,sessionId,onGamesChange,onSelectGame}) {
  const tr=useI18n();
  const [edit,setEdit]=useState(null);
  const fallback=useMemo(()=>resonanceSeed(game.genre),[game.genre]);
  const [feedback,setFeedback]=useState(null);
  const [busy,setBusy]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const memory=relay.memory;
  const paths=[...new Set([...(memory.paths || []),...(relay.paths || [])])];
  const picks=useMemo(()=>directResonance(memory),[memory]);
  const [scope,selectScope]=useState();
  const stored=scope ? game.config.stageRules?.[scope] : game.config.resonance;
  const source=edit || (stored?.chain && stored) || picks[0]?.rule || fallback;
  const rule=useMemo(()=>scope ? {...source,scope} : source,[scope,source]);
  const scene={scope,practice:scopeStart(game.genre,scope)};
  const fields=resonanceEvents[game.genre];
  const config=withCampaignRule(game.config,rule);
  const title=chain=>chain.map(e=>tr(fields[e])).join(' → ');
  const report=feedback?.rule===rule ? feedback : null;
  const change=patch=>{ setEdit({...rule,...patch}); setFeedback(null); };

  async function save() {
    setBusy(true);
    try {
      const {result}=await api.editorAction('forge_resonance',{
        gameId:game.id,sourceVersion:game.updatedAt,...rule,
      },sessionId);
      if(!result?.gameId) throw new Error(result?.error || tr('创建失败'));
      setFeedback({rule,id:result.gameId});
      onGamesChange?.();
    } catch(error) { setFeedback({rule,error:error.message}); }
    finally { setBusy(false); }
  }

  return <details className="weave relay-panel">
    <summary>{tr('共鸣分支')} <span>{tr(stored?.chain?'固定规则':'自主进化')} · {memory.runs} {tr('局')} · ✦ {memory.beacons.length}</span></summary>
    <fieldset disabled={busy}>
      <div className="sailing-card">
        <strong>{tr('世界记忆')}</strong>
        {relay.saveFailed && <small role="alert">{tr('本机存储不可用')}</small>}
        {memory.history.length || paths.length ? <>
          {!!paths.length && <small>{tr('重访捷径')} · {paths.join(' / ')}</small>}
          <small>{tr('最近三局的动作组合仅保存在本机。点亮的关卡重访时获得护盾和潜能。')}</small>
          <div className="weave-row">
            {practiceStages(game.genre,game.config).map((_,i)=>{
              const lit=memory.beacons.some(key=>parseInt(key,10)===i+1);
              return <span className="relay-stage" key={i} data-lit={lit}>{lit?'✦':'◇'} 0{i+1}</span>;
            })}
            <button type="button" onClick={()=>{ if(confirm) {setEdit(null);setFeedback(null);onForget();} setConfirm(!confirm); }}>
              {tr(confirm?'确认清除':'清除记忆')}
            </button>
            {confirm && <button type="button" onClick={()=>setConfirm(false)}>{tr('取消')}</button>}
          </div>
          <strong>{tr(stored?.chain?'实玩建议':'下一局规则')}</strong>
          {picks.map(({rule:option,count},i)=>
            <button type="button" className="relay-option" key={option.chain.join('-')}
              aria-pressed={rule===option} onClick={()=>{setEdit(option);setFeedback(null);}}>
              <span>{!stored?.chain && !i?'✦ ':''}{title(option.chain)} · {option.span}s</span>
              <span>×{count} · {tr(resonanceGifts[option.gift])}</span>
            </button>)}
        </> : <small>{tr('完成一局后，Agent 会根据实际动作组合设计下一局。')}</small>}
      </div>
      <CampaignScope genre={game.genre} config={game.config} existingOnly scope={scope} onChange={key=>{
        selectScope(key);setEdit(null);setFeedback(null);
      }}/>
      <RuleControls genre={game.genre} phaseRooms={game.config?.phaseRooms} rule={rule} change={change} muted={muted}
        reducedMotion={game.config?.presentation?.reducedMotion}/>
      <div className="weave-row">
        <button type="button" onClick={()=>setFeedback({rule,trial:probeResonance(game.genre,config,42,scene)})}>{tr('独立试跑')}</button>
        <button type="button" onClick={()=>onTry(config,undefined,undefined,game.genre,scene.practice)}>{tr('试玩分支')}</button>
        {report?.id ? <button type="button" className="weave-save" onClick={()=>onSelectGame(report.id)}>{tr('已保存 · 打开新草稿试玩 →')}</button>
          : <button type="button" className="weave-save" onClick={save}>{tr('另存为草稿')}</button>}
      </div>
      {report?.error && <small role="alert">{report.error}</small>}
      {report?.trial && <RouteReport genre={game.genre} trial={report.trial} seed={42} config={config} change={change}/>}
    </fieldset>
  </details>;
}
