import {publicError} from '../../shared/errors.js';
/**
 * rapidIterate tool - The "rapid iteration engine" for GenPlay.
 * Takes a game ID, optionally a user feedback string, and runs:
 *   1. self-reflection critique
 *   2. one-touch param sweep (difficulty/balance)
 *   3. auto-apply a matching theme if missing
 *   4. auto-apply a matching scenario if missing
 *   5. add procedural level data if genre supports it
 *   6. return a diff + summary of everything it changed
 *
 * This is the "make it better" button: one tool call, many deterministic improvements.
 */
import { tweakParamsTool } from './tweakParams.js';
import { applyStyleThemeTool } from './applyStyleTheme.js';
import { applyScenarioTool } from './applyScenario.js';
import { proceduralLevelTool } from './proceduralLevel.js';

export function rapidIterateTool(services = {}) {
  const { reflector, artifactMemory, gameService } = services;
  const tweak = tweakParamsTool(services);
  const theme = applyStyleThemeTool(services);
  const scenario = applyScenarioTool(services);
  const level = proceduralLevelTool(services);

  return {
    name: 'rapid_iterate',
    description: 'Rapid iteration engine: self-critique the game then auto-apply a sequence of quality improvements (balance, theme, scenario, level generation) based on reflection and user feedback.',
    parameters: {
      type: 'object',
      properties: {
        gameId: { type: 'string' },
        feedback: { type: 'string', description: 'Optional user feedback to steer iteration direction' },
        focus: { type: 'string', description: 'Optional focus: balance, visuals, narrative, content, all' },
      },
      required: ['gameId'],
    },
    async execute({ gameId, feedback, focus = 'all', sessionId }) {
      const game = await gameService?.getById?.(gameId);
      if (!game) return { ok: false, error: '未找到游戏' };

      // Step 1: self-reflect to produce critique + suggested actions
      const critique = reflector
        ? await reflector.critique({
            userMessage: feedback || '优化当前游戏',
            intent: { name: 'rapid_iterate' },
            toolResults: [{ tool: 'describe_game', result: { ok: true, summary: 'snapshot' } }],
            game,
          })
        : null;

      const actions = [];
      const diffs = [];
      const issues = critique?.issues || [];
      const foci = Array.isArray(focus) ? focus : String(focus).split(/[,\s]+/).filter(Boolean);
      const wants = (k) => focus === 'all' || foci.includes(k);

      // Step 2: balance sweep
      if (wants('balance')) {
        // Preset balanced profile: medium + mild hp/speed tune
        const r = await safe(tweak.execute({ gameId, difficulty: 'normal', sessionId }));
        if (r?.ok) { actions.push(r); diffs.push({ kind: 'tweak', summary: r.summary }); }
      }

      // Step 3: theme apply if missing
      if (wants('visuals') && !game.theme) {
        const themeKey = suggestTheme(game, critique);
        const r = await safe(theme.execute({ gameId, theme: themeKey, sessionId }));
        if (r?.ok) { actions.push(r); diffs.push({ kind: 'theme', summary: r.summary }); artifactMemory?.recordTheme?.(r.theme, gameId); }
      }

      // Step 4: scenario apply if missing
      if (wants('narrative') && !game.scenario) {
        const sc = suggestScenario(game, critique);
        const r = await safe(scenario.execute({ gameId, scenarioType: sc, sessionId }));
        if (r?.ok) { actions.push(r); diffs.push({ kind: 'scenario', summary: r.summary }); artifactMemory?.recordScenario?.(r.scenario, gameId); }
      }

      // Step 5: procedural level for genres that benefit
      if (wants('content')) {
        const levelType = levelTypeForGenre(game.genre);
        if (levelType) {
          const r = await safe(level.execute({ gameId, levelType, sessionId }));
          if (r?.ok) { actions.push(r); diffs.push({ kind: 'level', summary: r.summary }); }
        }
      }

      // Step 6: user-feedback guided tweaks (regex steering)
      if (feedback) {
        const fb = String(feedback).toLowerCase();
        if (/(难|hard|tough|challeng)/.test(fb)) {
          const r = await safe(tweak.execute({ gameId, difficulty: 'hard', sessionId }));
          if (r?.ok) diffs.push({ kind: 'tweak+', summary: r.summary });
        } else if (/(简单|易|easy|casual|轻松)/.test(fb)) {
          const r = await safe(tweak.execute({ gameId, difficulty: 'easy', sessionId }));
          if (r?.ok) diffs.push({ kind: 'tweak+', summary: r.summary });
        }
      }

      // Emit editor composite action
      const editorActions = [];
      if (diffs.length) editorActions.push({
        type: 'studio:refresh-game',
        payload: { gameId },
      }, {
        type: 'studio:apply-diff',
        payload: { gameId, applied: diffs.length > 0, diffs, critique },
      });

      return {
        ok: true,
        summary: `快速迭代引擎完成，共应用 ${diffs.length} 项优化${critique ? `（自检得分 ${critique.score.toFixed(2)}）` : ''}`,
        diffs,
        critique,
        iterations: actions.length,
        editorActions,
      };
    },
  };
}

async function safe(p) { try { return await p; } catch (e) { return { ok: false, error: publicError(e) }; } }

function suggestTheme(game, critique) {
  const genre = game.genre;
  if (genre === 'shooter' || genre === 'racing' || genre === 'maze') return 'cyberpunk';
  if (genre === 'roguelike' || genre === 'deckbuilder' || genre === 'rpg' || genre === 'battle') return 'retro_pixel';
  if (genre === 'visual_novel') return 'sakura';
  if (genre === 'platformer' || genre === 'breakout') return 'arcade';
  if (genre === 'sandbox' || genre === 'simulation' || genre === 'tower') return 'forest';
  if (genre === 'rhythm') return 'sunset';
  if (genre === 'idle' || genre === 'auto_battler') return 'ocean';
  if (genre === 'metroidvania') return 'cyberpunk';
  if (genre === 'puzzle') return 'sakura';
  if (genre === 'snake' || genre === 'adventure') return 'sunset';
  return 'retro_pixel';
}

function suggestScenario(game, critique) {
  const genre = game.genre;
  if (['shooter', 'racing', 'rhythm', 'maze'].includes(genre)) return 'space';
  if (['rpg', 'roguelike', 'deckbuilder', 'battle', 'platformer', 'metroidvania', 'tower', 'sandbox'].includes(genre)) return 'fantasy';
  if (['visual_novel', 'idle', 'auto_battler', 'puzzle', 'breakout', 'snake', 'simulation', 'adventure'].includes(genre)) return 'cyber';
  return 'fantasy';
}

function levelTypeForGenre(genre) {
  switch (genre) {
    case 'roguelike': return 'roguelike';
    case 'metroidvania': return 'metroidvania';
    case 'platformer': return 'platformer';
    case 'tower': return 'tower';
    case 'maze': return 'maze';
    case 'rhythm': return 'rhythm';
    case 'sandbox': return 'sandbox';
    case 'puzzle': return 'puzzle';
    default: return null;
  }
}
