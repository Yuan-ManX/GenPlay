import { melodyField, melodyRoute, scoreProblem } from '../../shared/weaveScore.js';
import { weaveRuleSchema } from '../../shared/design.js';
import { weaveMarks, weaveBranch, weaveChapters, weaveGates, weaveMaxBranches, weaveConfig, weaveMotion, weaveGoals, weaveTriggers, weaveEffects, weaveSkies, weaveVoices } from '../../web/src/gameplay/weave.js';

const events = { dash:/冲刺|\bdash(?:ing)?\b/i, beat:/四拍|four beats/i, light:/点亮|light(?:ing)? a star/i, hit:/撞击|受击|taking damage/i };
const effects = {shield:/护盾|shield/i, slow:/减速|slow/i, score:/加分|score/i, pull:/吸引|pull/i, clear:/清空|clear/i};
const matchKey = (choices,text) => Object.keys(choices).find(k=>choices[k].test(text));
function melodyFromBrief(text) {
  return text.match(/(?:旋律|乐谱|melody)\s*[:：]?\s*([A-G]\d(?:[\s-]+[A-G]\d)*)/i)?.[1];
}

function fromBrief(brief) {
  const base = [];
  const find = options => Object.keys(options).find(key => base.some(part=>part.includes(
    Array.isArray(options[key]) ? options[key][0] : options[key])));
  const rules = brief.split(/[，。；,;\n]/).flatMap(sentence => {
    const combo = sentence.split(/后(?:两|2)拍内|\s+followed by\s+/i);
    const after = combo.length>1 ? matchKey(events,combo[0]) : undefined;
    const when = matchKey(events,combo.at(-1));
    const then = matchKey(effects,sentence);
    if (!when || !then) {
      base.push(sentence);
      return [];
    }
    const times = sentence.replace('两次','二次').match(/每\s*([2-8二三四五六七八])\s*次/);
    const every = times && (Number(times[1]) || '零一二三四五六七八'.indexOf(times[1]));
    const voice = Object.keys(weaveVoices).find(k=>sentence.includes(weaveVoices[k]));
    const motion = Object.keys(weaveMotion).find(k=>sentence.includes(weaveMotion[k]));
    const mark = verbs => Object.keys(weaveMarks).find(k=>verbs.some(verb=>sentence.includes(verb+weaveMarks[k])));
    const remember = mark(['记住','留下']) || sentence.match(/remember (ember|pearl|leaf)\b/i)?.[1]?.toLowerCase();
    const requires = mark(['持有','拥有']) || sentence.match(/with (ember|pearl|leaf)\b/i)?.[1]?.toLowerCase();
    const sky = Object.keys(weaveSkies).find(k=>sentence.includes(weaveSkies[k][0]) || new RegExp('sky '+k,'i').test(sentence));
    return [{when,then,every,voice,motion,after,remember,requires,sky}];
  });
  return {
    motion: find(weaveMotion), sky: find(weaveSkies), voice: find(weaveVoices),
    goal: /守住|生存/.test(brief) ? 'survive' : /自由采集/.test(brief) ? 'open' : 'path',
    tempo: Number(brief.match(/(\d{2,3})\s*(?:bpm|拍)/i)?.[1]) || 100,
    rules: rules.length ? rules : undefined,
  };
}

export function weaveDesign({name,brief}) {
  const {route,...score} = weaveConfig(fromBrief(brief));
  const melody = melodyFromBrief(brief);
  return {name,brief,...score,...(melody ? {melody} : {}),branching:hasBranches(brief)};
}

const hasBranches = brief => /分支航路|分支剧情|多结局|多章节|branching/i.test(brief);

const scoreFields = {
  motion: { type: 'string', enum: Object.keys(weaveMotion) },
  sky: { type: 'string', enum: Object.keys(weaveSkies) },
  goal: { type: 'string', enum: Object.keys(weaveGoals) },
  voice: { type: 'string', enum: Object.keys(weaveVoices) },
  tempo: { type: 'number', minimum: 60, maximum: 160 },
  route: { type: 'array', minItems: 3, maxItems: 12, description: 'Star coordinates in percentages [x,y]. Height determines pitch.',
    items: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'number' } } },
  rules: { type: 'array', maxItems: 5, items: weaveRuleSchema },
};

export function weaveWorldTool({ gameService }) {
  return {
    name: 'weave_world',
    description: '新建织境游戏。把星点路径、节拍、目标与事件规则组合为独立可玩的世界。只生成新草稿。',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' }, brief: { type: 'string' }, melody:melodyField,
        ...scoreFields,
        sourceId: { type:'string', description:'创建分支时原作的 ID' },
        sourceVersion: { type:'string', description:'试演时原作的更新时间' },
        branching: { type:'boolean', description:'自动生成普通归港、信标归港、遇险三条后续航路' },
        voyage: { type:'array', maxItems:weaveMaxBranches, description:'自定义航路，首章为 0，分支按顺序从 1 编号。每章同一条件最多一条后续航路。',
          items:{ type:'object', required:['parent','gate','spec'], properties:{
            parent:{type:'integer',minimum:0,maximum:weaveMaxBranches-1}, gate:{type:'string',enum:Object.keys(weaveGates)},
            title:{type:'string',maxLength:12}, line:{type:'string',maxLength:22},
            spec:{type:'object',properties:scoreFields},
          } } },
      },
    },
    async execute({ name, brief = '', melody, sourceId, sourceVersion, voyage, branching, ...args }) {
      melody ??= args.route ? undefined : melodyFromBrief(String(brief));
      if (melody!==undefined && args.route) return {ok:false,error:'请单独提供音符或坐标。'};
      if (melody!==undefined) args.route = melodyRoute(melody);
      const weave = weaveConfig({ ...fromBrief(String(brief)), ...args });
      const automatic = branching ?? hasBranches(brief);
      const branches = voyage ?? (automatic ? Object.keys(weaveGates).map(gate => weaveBranch(weave,0,gate)) : []);
      const chapters = weaveChapters({ weave, voyage:branches });
      if (!chapters) return { ok:false, error:'航路无效。每个分支须连接已有章节，同一章的触发条件不能重复。' };
      const error = scoreProblem(chapters.flatMap(c=>c.spec.rules),melody);
      if (error) return {ok:false,error};
      const config = { weave };
      if (chapters.length > 1) config.voyage = chapters.slice(1);
      const meta = {};
      if (sourceId) {
        const source = await gameService.getById(sourceId);
        if (!source) return { ok:false, error:'原作已不存在，无法关联新航路' };
        if (sourceVersion && source.updatedAt !== sourceVersion) return { ok:false, error:'原作已更新，请重新录制后再另存航路。' };
        meta.weaveOrigin = { id:source.id, name:source.name };
      }
      const game = await gameService.create({
        name: String(name || '星灯渡口').slice(0, 60), genre: 'weave', description: String(brief).slice(0, 500),
        status: 'draft', config, meta, scripts: 'genplay::weave config.weave',
      });
      const rules = weave.rules.map(r => (r.requires ? '持有'+weaveMarks[r.requires]+' · ' : '') +
        (r.after ? weaveTriggers[r.after]+'后两拍内' : '') + weaveTriggers[r.when] + (r.every ? ' × ' + r.every : '') +
        ' → ' + [weaveEffects[r.then],weaveVoices[r.voice],weaveMotion[r.motion],weaveSkies[r.sky]?.[0],r.remember && '记住'+weaveMarks[r.remember]].filter(Boolean).join(' + ')).join('，');
      const map = chapters.slice(1).map(c => chapters[c.parent].title + ' · ' + weaveGates[c.gate] + ' → ' + c.title);
      return {
        ok: true, gameId: game.id, game,
        summary: `《${game.name}》 · ${weaveGoals[weave.goal]} · ${weave.route.length} 个星点 · ${weave.tempo} BPM。\n${rules}\n${map.length ? map.join('\n') + '\n' : ''}点击星点航行，靠近白色小灯完成救援。结局会影响下一局。`,
        editorActions: [{ type: 'studio:select-game', payload: { gameId: game.id } }, { type: 'sidebar:refresh-list' }],
      };
    },
  };
}
