/**
 * configure_presentation - Control the immersive presentation layer of a
 * game: master audio volume / mute, reduced motion, colorblind-friendly
 * palette, HUD scale, best-score display and achievement toasts.
 * Values live on config.presentation and are read by the studio preview and
 * the exported playable build at runtime.
 */

const BOOLEAN_FIELDS = [
  ['muted', '静音'],
  ['reducedMotion', '减弱动态'],
  ['colorblind', '色盲友好'],
  ['showBestScore', '显示最佳分数'],
  ['achievementToasts', '成就弹窗'],
];

export function configurePresentationTool({ gameService }) {
  return {
    name: 'configure_presentation',
    description: 'Configure the immersive presentation layer: audio volume/mute, reduced motion, colorblind palette, HUD scale, best score display and achievement toast toggles. Stored on config.presentation and applied live at runtime.',
    parameters: {
      type: 'object',
      properties: {
        gameId: { type: 'string' },
        volume: { type: 'number', description: 'master audio volume 0 - 1' },
        muted: { type: 'boolean', description: 'mute all game audio' },
        reducedMotion: { type: 'boolean', description: 'disable screen shake and heavy motion' },
        colorblind: { type: 'boolean', description: 'use a colorblind-friendly accent palette' },
        hudScale: { type: 'number', description: 'HUD scale 0.8 - 1.5' },
        showBestScore: { type: 'boolean', description: 'show the persisted best score in the HUD' },
        achievementToasts: { type: 'boolean', description: 'show achievement unlock toasts' },
      },
      required: ['gameId'],
    },
    async execute({ gameId, volume, muted, reducedMotion, colorblind, hudScale, showBestScore, achievementToasts }) {
      if (!gameService) return { ok: false, error: 'Game service not ready' };
      if (!gameId) return { ok: false, error: 'gameId is required' };

      const game = await gameService.getById(gameId);
      if (!game) return { ok: false, error: `Game not found: ${gameId}` };

      const config = structuredClone(game.config || {});
      const presentation = { ...(config.presentation || {}) };
      const changes = [];

      if (volume !== undefined && volume !== null) {
        let v = Number(volume);
        if (Number.isFinite(v)) {
          if (v > 1) v /= 100; // accept 0-100 scale input
          v = Math.max(0, Math.min(1, v));
          if (presentation.volume !== v) {
            presentation.volume = v;
            changes.push(`音量=${Math.round(v * 100)}%`);
          }
        }
      }

      const booleanInputs = { muted, reducedMotion, colorblind, showBestScore, achievementToasts };
      for (const [key, label] of BOOLEAN_FIELDS) {
        const value = booleanInputs[key];
        if (value === undefined || value === null) continue;
        const bool = Boolean(value);
        if (presentation[key] !== bool) {
          presentation[key] = bool;
          changes.push(`${label}=${bool ? '开' : '关'}`);
        }
      }

      if (hudScale !== undefined && hudScale !== null) {
        const n = Number(hudScale);
        if (Number.isFinite(n)) {
          const v = Math.max(0.8, Math.min(1.5, n));
          if (presentation.hudScale !== v) {
            presentation.hudScale = v;
            changes.push(`HUD缩放=${v}`);
          }
        }
      }

      if (!changes.length) {
        return { ok: false, error: 'No presentation values provided. Pass volume / muted / reducedMotion / colorblind / hudScale / showBestScore / achievementToasts.' };
      }

      config.presentation = presentation;
      const updated = await gameService.update(gameId, { config });
      return {
        ok: true,
        game: updated,
        presentation,
        config,
        summary: `沉浸体验已更新：${changes.join(' · ')}。预览与导出游戏实时生效`,
        editorActions: [{
          type: 'studio:patch-config',
          gameId,
          payload: { after: config, changes },
        }],
      };
    },
  };
}
