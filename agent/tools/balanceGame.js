import { checkGameplay } from './playTest.js';

// These engines consume enemy.speed and treat an early game-over as a loss.
const speedGenres = new Set(['shooter', 'adventure', 'platformer', 'tower', 'battle']);

export function balanceGameTool({ gameService }) {
  return {
    name: 'balance_game',
    description: 'Auto-balance game difficulty by running a playtest simulation and adjusting player/enemy config based on detected issues. Returns a before/after balance report.',
    parameters: {
      type: 'object',
      properties: {
        gameId: { type: 'string' },
        duration: { type: 'number', description: 'Playtest duration in seconds (default 10)' },
        seed: { type: 'number', description: 'Random seed for reproducible simulation' },
        targetDifficulty: { type: 'string', enum: ['easy', 'normal', 'hard'], description: 'easy | normal | hard (default: normal)' },
      },
      required: ['gameId'],
    },
    async execute({ gameId, duration, seed, targetDifficulty, sessionId }) {
      if (!gameService) return { ok: false, error: 'Game service not ready' };
      if (!gameId) return { ok: false, error: 'gameId is required' };

      const game = await gameService.getById(gameId);
      if (!game) return { ok: false, error: `Game not found: ${gameId}` };

      const target = targetDifficulty || 'normal';
      const threshold = { easy: 10, normal: 6, hard: 3 }[target];
      if (typeof threshold !== 'number') return { ok: false, error: 'Unknown difficulty' };

      const before = game.config || {};
      const baseline = await checkGameplay(game, duration ?? 10, seed);
      if (baseline.outcome === 'invalid') return { ok: false, error: baseline.issues.join('，') };
      const speed = before.enemy?.speed;
      let updated = game;
      let report = baseline;
      const adjustments = [];
      const earlyLoss = baseline.outcome === 'over' && baseline.frames < threshold * 60;
      const earlyWin = baseline.outcome === 'won' && baseline.frames < threshold * 60;
      if (speedGenres.has(game.genre) && Number.isFinite(speed) && speed > 0 && (earlyLoss || earlyWin)) {
        const cfg = structuredClone(before);
        cfg.enemy.speed = Math.max(0.1, +(speed * (earlyLoss ? 0.85 : 1.15)).toFixed(2));
        const candidate = await checkGameplay({ ...game, config: cfg }, baseline.duration, baseline.seed);
        // Keep the candidate only when identical inputs show a measurable improvement.
        if (!candidate.issues.length && candidate.frames > baseline.frames &&
            (earlyLoss || candidate.outcome === 'won')) {
          updated = await gameService.update(gameId, { config: cfg });
          if (!updated) return { ok: false, error: 'Game not found' };
          report = candidate;
          adjustments.push({ field: 'enemy.speed', from: speed, to: cfg.enemy.speed,
            reason: earlyLoss ? '延长开局存活时间' : '延长过短的通关时间' });
        }
      }
      const editorActions = [{ type: 'studio:show-playtest', gameId, payload: report }];
      if (adjustments.length) editorActions.unshift({
        type: 'studio:patch-config', gameId, payload: { after: updated.config, changes: ['enemy.speed'] },
      });
      return {
        ok: true, game: updated, targetDifficulty: target, baseline, playtest: report,
        adjustments, before, after: updated.config, readOnly: !adjustments.length, editorActions,
        summary: adjustments.length
          ? `敌人速度 ${speed} → ${updated.config.enemy.speed}，同种子试玩 ${baseline.frames} → ${report.frames} 帧`
          : '本次固定输入试玩未找到有验证依据的速度调整，保留原配置。',
      };
    },
  };
}
