/**
 * GameConfigGenerator - AI 游戏配置生成器
 *
 * 职责：根据用户的自然语言描述 + 选定 genre，
 *   1) 调用 LLM 输出符合该 genre config schema 的差异化 JSON（覆盖模板默认值）
 *   2) LLM 未启用时，回退到本地规则引擎（按描述关键词调整难度/属性/规则）
 *
 * 设计要点：
 *  - 输出始终是合法 config（不破坏前端引擎约定的字段）
 *  - 与模板默认值深度合并（LLM 仅覆盖差异部分，未声明字段保留模板值）
 *  - LLM 失败时静默回退，不阻断游戏创建
 */

import { LOCAL_RULES, localAdjust } from '../../shared/localAdjust.js';

// 各 genre 的 config schema 约束（用于约束 LLM 输出 + 本地规则调整）
const SCHEMA = {
  shooter:   { player: ['hp','speed','fireRate','bulletSpeed'], enemy: ['spawnEvery','speed','hp'], scoring: ['kill'] },
  adventure: { player: ['hp','speed'], coin: ['speed'], enemy: ['spawnEvery','speed'], scoring: ['coin'] },
  rpg:       { player: ['name','hp','mp','atk','def','skills'], enemy: ['name','hp','atk','def','ai'], turn: ['mode'] },
  puzzle:    { grid: ['size'] },
  battle:    { player: ['name','hp','speed','attacks','block'], enemy: ['name','hp','speed','ai','attacks'], stage: ['width','height','ground'] },
  racing:    { player: ['speed','lanes'], obstacle: ['spawnEvery','speed'], scoring: ['survive'] },
  simulation:{ player: ['speed','capacity'], resource: ['spawnEvery','types','value'], scoring: ['collect'] },
  platformer:{ player: ['hp','speed','jumpForce','gravity','maxJumps'], platform: ['count','gapMin','gapMax','heightVar'], enemy: ['spawnEvery','speed','patrolRange'], scoring: ['stomp','coin'] },
  tower:     { player: ['gold','lives'], tower: ['cost','range','damage','fireRate'], enemy: ['spawnEvery','hp','speed','reward'], wave: ['count','enemiesPerWave'] },
  snake:     { grid: ['cellSize','cols','rows'], snake: ['speed','initialLength'], food: ['value','growth'] },
  breakout:  { paddle: ['w','speed'], ball: ['r','speed'], brick: ['rows','cols','w','h','gap','hp'] },
  maze:      { grid: ['cols','rows','cellSize'], player: ['speed'] },
  rhythm:    { track: ['lanes','noteSpeed','hitLine'], song: ['bpm','notes'], scoring: ['perfect','good','miss'], judgement: ['perfect','good','miss'] },
};

export class GameConfigGenerator {
  constructor({ provider } = {}) {
    this.provider = provider;
  }

  /**
   * 生成专属 config
   * @param {string} genre - 游戏类型 key
   * @param {string} description - 用户描述
   * @param {object} baseConfig - 模板默认 config（作为合并基线）
   * @returns {Promise<{config, source: 'llm'|'local'|'template', note: string}>}
   */
  async generate(genre, description, baseConfig) {
    // 1. 优先尝试 LLM 生成
    if (this.provider?.enabled) {
      try {
        const llmConfig = await this._callLLM(genre, description, baseConfig);
        if (llmConfig) {
          return {
            config: deepMerge(baseConfig, llmConfig),
            source: 'llm',
            note: '已由 LLM 根据你的描述生成专属玩法参数',
          };
        }
      } catch (err) {
        // 静默回退
      }
    }
    // 2. 本地规则生成
    const localConfig = localAdjust(genre, description, baseConfig);
    if (localConfig) {
      return {
        config: localConfig,
        source: 'local',
        note: '已根据描述关键词调整难度与参数（未配置 LLM Key，启用本地规则引擎）',
      };
    }
    // 3. 模板默认
    return { config: baseConfig, source: 'template', note: '已使用类型默认参数' };
  }

  async _callLLM(genre, description, baseConfig) {
    const schema = SCHEMA[genre];
    if (!schema) return null;

    const prompt = this._buildPrompt(genre, description, baseConfig, schema);
    const reply = await this.provider.chat({
      systemPrompt: '你是 GenPlay 游戏参数生成器。仅输出严格 JSON，不要任何解释文字、不要 markdown 代码块标记。',
      history: [],
      userMessage: prompt,
    });
    return this._parseLLMJson(reply, schema);
  }

  _buildPrompt(genre, description, baseConfig, schema) {
    const schemaDesc = Object.entries(schema)
      .map(([group, keys]) => `${group}: { ${keys.join(', ')} }`)
      .join('\n');
    return [
      `游戏类型：${genre}`,
      `玩家描述：${description || '（未提供具体描述，使用合理默认）'}`,
      `当前模板默认 config：${JSON.stringify(baseConfig)}`,
      ``,
      `可调整字段（仅输出这些字段的子集，不要添加新字段）：`,
      schemaDesc,
      ``,
      `请根据描述调整上述字段的数值，输出严格 JSON。要求：`,
      `1. 仅输出 JSON 对象，无任何前后缀`,
      `2. 数值合理且与描述语义匹配（如"困难"则降低玩家HP、提升敌人速度）`,
      `3. 数组字段（如 skills、types）可整体替换`,
      `4. 未提及的字段不要输出（保留模板默认值）`,
    ].join('\n');
  }

  _parseLLMJson(reply, schema) {
    if (!reply) return null;
    // 剥离可能的 markdown 代码块
    let text = String(reply).trim();
    text = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end < 0) return null;
    try {
      const obj = JSON.parse(text.slice(start, end + 1));
      // 过滤掉 schema 外的字段
      const cleaned = {};
      for (const group of Object.keys(schema)) {
        if (obj[group] && typeof obj[group] === 'object') {
          cleaned[group] = {};
          for (const key of schema[group]) {
            if (key in obj[group]) cleaned[group][key] = obj[group][key];
          }
        }
      }
      return Object.keys(cleaned).length ? cleaned : null;
    } catch {
      return null;
    }
  }
}

function deepMerge(base, override) {
  if (Array.isArray(base) || Array.isArray(override)) return override !== undefined ? override : base;
  if (typeof base !== 'object' || base === null) return override !== undefined ? override : base;
  if (typeof override !== 'object' || override === null) return override !== undefined ? override : base;
  const out = { ...base };
  for (const k of Object.keys(override)) {
    out[k] = deepMerge(base[k], override[k]);
  }
  return out;
}

export { SCHEMA, LOCAL_RULES };
