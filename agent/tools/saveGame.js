/**
 * saveGame tool - explicit save/flush of pending edits.
 * Accepts optional patch payloads for any game section (name, description, config,
 * scripts, theme, scenario, meta, assets, npcs, nodeGraph) so Agent can batch
 * multiple field updates through one atomic editor action.
 */
export function saveGameTool({ gameService }) {
  return {
    name: 'save_game',
    description: 'Save current game edits. Accepts partial patches for any section (name/description/config/scripts/theme/scenario/meta/assets/npcs/nodeGraph).',
    parameters: {
      type: 'object',
      required: ['gameId'],
      properties: {
        gameId: { type: 'string' },
        name: { type: 'string' },
        description: { type: 'string' },
        genre: { type: 'string' },
        config: { type: 'object' },
        scripts: { type: 'string' },
        theme: { type: 'object' },
        scenario: { type: 'object' },
        meta: { type: 'object' },
        assets: { type: 'array', items: { type: 'object' } },
        npcs: { type: 'array', items: { type: 'object' } },
        nodeGraph: { type: 'object' },
      },
    },
    async execute(args) {
      const { gameId, ...patch } = args;
      if (!gameId) return { ok: false, error: 'gameId required' };
      // strip known non-game fields without polluting patch
      const { sessionId, ...rest } = patch;
      const clean = {};
      for (const [k, v] of Object.entries(rest)) {
        if (v !== undefined) clean[k] = v;
      }
      const updated = await gameService.update(gameId, clean);
      if (!updated) return { ok: false, error: 'Game not found', summary: '保存失败：游戏不存在' };
      return {
        ok: true,
        summary: '游戏已保存',
        game: updated,
        editorActions: [
          { type: 'studio:refresh-game', payload: { gameId } },
          { type: 'sidebar:refresh-list', payload: { updated: gameId } },
        ],
      };
    },
  };
}
