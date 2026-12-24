import { campaignConfig, creationRule, resonanceSchema, ruleProblem } from '../../shared/campaignDesign.js';
import { resonanceEvents, resonanceGifts } from '../../web/src/gameplay/resonance.js';
import { getTemplate, listGenres } from '../templates/gameTemplates.js';
import { GameConfigGenerator } from '../providers/gameConfigGenerator.js';

export function createGameTool({ gameService, provider } = {}) {
  const configGen = new GameConfigGenerator({ provider });
  return {
    name: 'create_game',
    description: '创建一个新的 AI 原生游戏，根据用户描述由 LLM/本地规则生成专属玩法参数',
    parameters: {
      type: 'object',
      properties: {
        resonance: resonanceSchema,
        name: { type: 'string', description: '游戏名称' },
        genre: { type: 'string', enum: listGenres().map(({ key }) => key), description: '游戏类型' },
        description: { type: 'string', description: '游戏描述（用于让 LLM 生成专属参数）' },
      },
    },
    async execute({ name = 'Untitled Game', genre = 'adventure', description = '', platform = 'web', resonance, reviewedDesign } = {}) {
      if (!gameService) return { ok: false, error: '游戏数据服务未就绪' };
      const template = getTemplate(genre);

      const rule = creationRule(genre, description, resonance);
      const error = rule && ruleProblem(genre,rule);
      if (error) return {ok:false,error};
      // Reviewed steps already contain the planned tuning. Re-generating
      // physics here would invalidate the private rehearsal.
      const generator=reviewedDesign ? new GameConfigGenerator() : configGen;
      const {config,source,note} = rule ? {
        config:campaignConfig({genre,description,resonance:rule}),
        source:'design',
        note:rule.span+' 秒内 '+rule.chain.map(key=>resonanceEvents[genre][key]).join(' → ')+
          '，首次奖励'+resonanceGifts[rule.gift]+'，重访奖励'+resonanceGifts[rule.returnGift]+'。',
      } : await generator.generate(genre,description,structuredClone(template.config));

      const game = await gameService.create({
        name,
        genre,
        description,
        platform,
        status: 'draft',
        config,
        scripts: template.scripts,
      });

      const editorActions = [
        {
          type: 'studio:select-game',
          payload: { gameId: game.id, name: game.name, genre: game.genre },
        },
        {
          type: 'sidebar:refresh-list',
          payload: { reason: 'new-game' },
        },
      ];

      return {
        ok: true,
        game,
        gameId: game.id,
        configSource: source,
        editorActions,
        summary: `已创建「${template.label}」游戏「${game.name}」（ID：${game.id}）。${reviewedDesign && !rule ? '已采用计划中的初始参数。' : note}`,
      };
    },
  };
}
