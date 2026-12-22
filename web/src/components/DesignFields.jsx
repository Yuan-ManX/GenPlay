import { useState } from 'react';
import { designActions } from '../../../shared/design.js';
import { getLabel } from '../gameplay/registry.js';
import { weaveTriggers, weaveEffects, weaveMotion, weaveSkies, weaveVoices, weaveGoals } from '../gameplay/weave.js';
import { useI18n } from '../i18n/Language.jsx';

const labels = {
  name:'游戏名称',brief:'创作描述',genre:'游戏类型',description:'创作描述',theme:'视觉主题',speed:'移速',hp:'生命值',
  enemySpeed:'敌人速度',enemyHp:'敌人生命值',difficulty:'难度',mood:'音乐情绪',bars:'小节',seed:'种子',
  duration:'试玩秒数',goal:'胜利条件',tempo:'BPM',sky:'天空',voice:'音色',motion:'动作',
  branching:'分支航路',when:'触发',then:'规则效果',every:'触发间隔',
};
const choices = {
  theme:{retro_pixel:'像素复古',cyberpunk:'赛博朋克',sakura:'樱花物语',arcade:'黄金街机',
    sunset:'日落狂想',ocean:'深海秘境',forest:'绿林深处'},
  difficulty:{easy:'简单',normal:'普通',hard:'困难',hell:'地狱'},
  mood:{calm:'舒缓',intense:'激烈',boss:'Boss',menu:'菜单配乐',victory:'胜利配乐'},
  when:weaveTriggers,then:weaveEffects,voice:weaveVoices,motion:weaveMotion,goal:weaveGoals,
  branching:{true:'已启用',false:'已停用'},
};
function display(key,value,tr) {
  if (key==='genre') return tr(getLabel(value));
  if (key==='sky') return tr(weaveSkies[value][0]);
  return choices[key] ? tr(choices[key][value]) : String(value);
}

function Rules({schema,rows,change}) {
  const tr = useI18n();
  return <div className="gp-design-rules">
    {rows.map((item,i)=><div className="gp-design-rule" key={i}>
      <Fields schema={schema.items} values={item} optional={['voice','motion']}
        change={change && (next=>change(rows.map((row,j)=>i===j ? next : row)))}/>
      {change && rows.length>schema.minItems &&
        <button type="button" onClick={()=>change(rows.filter((_,j)=>j!==i))}>{tr('移除规则')}</button>}
    </div>)}
    {change && rows.length<schema.maxItems &&
      <button type="button" onClick={()=>change([...rows,{when:'light',every:1,then:'shield'}])}>{tr('添加规则')}</button>}
  </div>;
}

function Fields({schema,values,change,optional=[]}) {
  const tr = useI18n();
  const keys = Object.keys(schema.properties).filter(key=>Object.hasOwn(values,key) || (change && optional.includes(key)));
  return keys.map(key=>{
    const value = values[key];
    const rule = schema.properties[key];
    if (key==='rules') return <Rules key={key} schema={rule} rows={value}
      change={change && (rules=>change({...values,rules}))}/>;
    const label = tr(labels[key]);
    if (!change) return <span className="gp-design-value" key={key}><small>{label}</small>{display(key,value,tr)}</span>;
    const update = next=>{
      const copy = {...values,[key]:next};
      if (next===undefined) delete copy[key];
      change(copy);
    };
    let options = rule.type==='boolean' ? [true,false] : rule.enum;
    if (optional.includes(key)) options = [undefined,...options];
    return <label key={key}>{label}
      {options ? <select value={String(value)} onChange={e=>update(options[e.target.selectedIndex])}>
        {options.map(item=><option key={String(item)} value={String(item)}>{item===undefined ? tr('无') : display(key,item,tr)}</option>)}
      </select> : rule.type==='string' ?
        <textarea rows={['description','brief'].includes(key)?3:1} required maxLength={rule.maxLength} value={value} onChange={e=>update(e.target.value)}/> :
        <input type="number" min={rule.minimum} max={rule.maximum} step={rule.type==='integer'?1:'any'} required
          value={value} onChange={e=>update(e.target.value===''?'':e.target.valueAsNumber)}/>}
    </label>;
  });
}

export default function DesignFields({action,editing,save,cancel}) {
  const tr = useI18n();
  const [values,setValues] = useState(action.params);
  const schema = designActions[action.name];
  if (!editing) return <div className="gp-design"><Fields schema={schema} values={action.params}/></div>;
  return <form className="gp-design" onSubmit={e=>{e.preventDefault();save(values);}}>
    <Fields schema={schema} values={values} change={setValues}/>
    <div className="gp-design-buttons">
      <button className="gp-plan-go" type="submit">{tr('更新')}</button>
      <button type="button" onClick={cancel}>{tr('返回')}</button>
    </div>
  </form>;
}
