import { practiceStages } from '../gameplay/practice.js';
import { useI18n } from '../i18n/Language.jsx';

export function sceneTitle(genre,config,scope,tr) {
  if(!scope) return tr('全局默认');
  const [level,phase]=scope.split('.');
  const name=genre==='shooter' ? (phase==='boss'?'首领战':phase==='wave'?'敌群':'星域')
    : practiceStages(genre,config)[Number(level)-1];
  return '0'+level+' · '+tr(name);
}

export function CampaignScope({genre,config,scope,onChange,existingOnly=false}) {
  const tr=useI18n();
  const stages=practiceStages(genre,config);
  const keys=stages.flatMap((_,i)=>{
    const n=String(i+1);
    return genre==='shooter' ? [n,n+'.wave',n+'.boss'] : [n];
  });
  const saved=config.stageRules || {};
  const options=existingOnly ? keys.filter(k=>saved[k]) : keys;
  if(!options.length) return null;
  return <label className="campaign-scope">
    <span>{tr('规则范围')}</span>
    <select value={scope || ''} onChange={e=>onChange(e.target.value || undefined)}>
      {['',...options].map(key=><option key={key} value={key}>
        {sceneTitle(genre,config,key,tr)}{saved[key]?'  ◆':''}
      </option>)}
    </select>
  </label>;
}
