import { weaveBranch, weaveChapters, weaveGates, weaveMaxBranches, weaveConfig, weaveMotion, weaveGoals, weaveTriggers, weaveEffects, weaveSkies, weaveVoices } from '../../web/src/gameplay/weave.js';

function fromBrief(brief) {
  const base = [];
  const find = options => Object.keys(options).find(key => base.some(part=>part.includes(
    Array.isArray(options[key]) ? options[key][0] : options[key])));
  const rules = brief.split(/[，。；,;\n]/).flatMap(sentence => {
    const when = Object.keys(weaveTriggers).find(k => sentence.includes(
      { dash: '冲刺', beat: '四拍', light: '点亮', hit: '撞击' }[k]));
    const then = Object.keys(weaveEffects).find(k => sentence.includes(
      { shield: '护盾', slow: '减速', score: '加分', pull: '吸引', clear: '清空' }[k]));
    if (!when || !then) {
      base.push(sentence);
      return [];
    }
    const times = sentence.replace('两次','二次').match(/每\s*([2-8二三四五六七八])\s*次/);
    const every = times && (Number(times[1]) || '零一二三四五六七八'.indexOf(times[1]));
    const voice = Object.keys(weaveVoices).find(k=>sentence.includes(weaveVoices[k]));
    const motion = Object.keys(weaveMotion).find(k=>sentence.includes(weaveMotion[k]));
    return [{when,then,every,voice,motion}];
  });
  return {
    motion: find(weaveMotion), sky: Object.keys(weaveSkies).find(k=>brief.includes(weaveSkies[k][0])), voice: find(weaveVoices),
    goal: /守住|生存/.test(brief) ? 'survive' : /自由采集/.test(brief) ? 'open' : 'path',
    tempo: Number(brief.match(/(\d{2,3})\s*(?:bpm|拍)/i)?.[1]) || 100,
    rules: rules.length ? rules : undefined,
  };
}

export function weaveDesign({name,brief}) {
  const {route,...score} = weaveConfig(fromBrief(brief));
  return {name,brief,...score,branching:hasBranches(brief)};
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
  rules: { type: 'array', maxItems: 5, items: { type: 'object', required: ['when','then'], properties: {
    when: { type: 'string', enum: Object.keys(weaveTriggers) },
    every: {type:'integer',minimum:1,maximum:8,description:'每累计 N 次同类事件触发一次，每局重新计数'},
    voice: {type:'string',enum:Object.keys(weaveVoices),description:'触发时叠加的音色'},
    motion: {type:'string',enum:Object.keys(weaveMotion),description:'触发时在角色处播放的动画'},
    then: { type: 'string', enum: Object.keys(weaveEffects) },
  } } },
};

export function weaveWorldTool({ gameService }) {
  return {
    name: 'weave_world',
    description: '新建织境游戏。把星点路径、节拍、目标与事件规则组合为独立可玩的世界。只生成新草稿。',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' }, brief: { type: 'string' },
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
    async execute({ name, brief = '', sourceId, sourceVersion, voyage, branching, ...args }) {
      const weave = weaveConfig({ ...fromBrief(String(brief)), ...args });
      const automatic = branching ?? hasBranches(brief);
      const branches = voyage ?? (automatic ? Object.keys(weaveGates).map(gate => weaveBranch(weave,0,gate)) : []);
      const chapters = weaveChapters({ weave, voyage:branches });
      if (!chapters) return { ok:false, error:'航路无效。每个分支须连接已有章节，同一章的触发条件不能重复。' };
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
      const rules = weave.rules.map(r => weaveTriggers[r.when] + (r.every ? ' × ' + r.every : '') +
        ' → ' + [weaveEffects[r.then],weaveVoices[r.voice],weaveMotion[r.motion]].filter(Boolean).join(' + ')).join('，');
      const map = chapters.slice(1).map(c => chapters[c.parent].title + ' · ' + weaveGates[c.gate] + ' → ' + c.title);
      return {
        ok: true, gameId: game.id, game,
        summary: `《${game.name}》 · ${weaveGoals[weave.goal]} · ${weave.route.length} 个星点 · ${weave.tempo} BPM。\n${rules}\n${map.length ? map.join('\n') + '\n' : ''}点击星点航行，靠近白色小灯完成救援。结局会影响下一局。`,
        editorActions: [{ type: 'studio:select-game', payload: { gameId: game.id } }, { type: 'sidebar:refresh-list' }],
      };
    },
  };
}
