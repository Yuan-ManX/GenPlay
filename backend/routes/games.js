import {publicError} from '../../shared/errors.js';
import { Router } from 'express';
import { GameController } from '../controllers/GameController.js';
import { validateBody } from '../middlewares/validate.js';
import { buildPlayableHtml } from '../../agent/export/playableBuilder.js';

export function gameRoutes(gameService, agentService) {
  const router = Router();
  const c = new GameController(gameService);

  // Helper to invoke an agent tool and return its result as JSON.
  // Used by the tool-backed REST sub-routes below.
  const invokeTool = async (req, res, toolName, argMapper) => {
    try {
      if (!agentService) return res.status(503).json({ error: 'Agent service not available' });
      const args = argMapper(req);
      const result = await agentService.runTool({
        toolName,
        args,
        sessionId: req.body?.sessionId,
      });
      res.json(result.result);
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  };

  // ---- Core CRUD ----
  router.get('/stats', c.stats);
  router.get('/', c.list);
  router.post('/', validateBody({ required: ['name'] }), c.create);

  router.post('/:id/variants', validateBody({ required: ['key', 'updatedAt'] }), async (req, res, next) => {
    try {
      const game = await gameService.saveVariant(req.params.id, req.body);
      res.status(201).json({ ok: true, game });
    } catch (err) { next(err); }
  });

  // ---- Community published listing (before :id so not shadowed) ----
  router.get('/published', c.listPublished);
  router.get('/published/:shareCode', c.getPublished);
  router.post('/published/:shareCode/play', c.playPublished);
  router.post('/published/:shareCode/like', c.likePublished);

  // ---- Asset library endpoints ----
  router.get('/assets/themes', c.listThemes);
  router.get('/assets/scenarios', c.listScenarios);
  router.get('/assets/snippets', c.listSnippets);
  router.get('/assets/node-presets', c.listNodePresets);
  router.get('/assets/search', c.searchAssetLibrary);
  router.post('/assets/install-snippet', c.installSnippet);
  router.get('/assets/user', c.listAssets);
  router.post('/assets/user', c.createAsset);
  router.post('/assets/user/:id/install', c.installAsset);

  // ---- Bundle import (before :id routes so the literal path is not shadowed) ----
  // Accepts an export_game bundle (object or JSON string) and creates a new
  // game record, closing the export -> import round-trip from the studio UI.
  router.post('/import', (req, res) =>
    invokeTool(req, res, 'import_game', (r) => ({ bundle: r.body?.bundle, newName: r.body?.newName })));

  // ---- Tool-backed REST sub-routes (direct tool invocation, no /editor/action proxy) ----
  // Each endpoint wraps an agent tool so the frontend can use REST semantics.
  router.post('/:id/export', (req, res) => invokeTool(req, res, 'export_game', (r) => ({ gameId: r.params.id })));
  router.post('/:id/screenshot', (req, res) => invokeTool(req, res, 'screenshot_game', (r) => ({ gameId: r.params.id, label: r.body?.label })));
  router.post('/:id/remix', (req, res) => invokeTool(req, res, 'remix_game', (r) => ({ sourceGameId: r.params.id, name: r.body?.name, tweak: r.body?.tweak })));
  router.post('/:id/profile', (req, res) => invokeTool(req, res, 'profile_game', (r) => ({ gameId: r.params.id, duration: r.body?.duration })));
  router.post('/:id/playtest', (req, res) => invokeTool(req, res, 'play_test', (r) => ({ gameId: r.params.id, duration: r.body?.duration, seed: r.body?.seed })));
  router.post('/:id/lint', (req, res) => invokeTool(req, res, 'lint_scripts', (r) => ({ gameId: r.params.id, scope: r.body?.scope })));
  router.post('/:id/translate', (req, res) => invokeTool(req, res, 'translate_game', (r) => ({ gameId: r.params.id, targetLang: r.body?.targetLang, sourceLang: r.body?.sourceLang, scope: r.body?.scope })));
  router.post('/:id/balance', (req, res) => invokeTool(req, res, 'balance_game', (r) => ({ gameId: r.params.id, targetDifficulty: r.body?.targetDifficulty, duration: r.body?.duration, seed: r.body?.seed })));
  router.post('/:id/fun-factor', (req, res) => invokeTool(req, res, 'analyze_fun_factor', (r) => ({ gameId: r.params.id })));
  router.post('/:id/tutorial', (req, res) => invokeTool(req, res, 'generate_tutorial', (r) => ({ gameId: r.params.id, steps: r.body?.steps, style: r.body?.style })));
  router.post('/:id/dialogue-tree', (req, res) => invokeTool(req, res, 'generate_dialogue_tree', (r) => ({ gameId: r.params.id, character: r.body?.character, topic: r.body?.topic, branches: r.body?.branches, depth: r.body?.depth, title: r.body?.title })));
  router.post('/:id/compose-music', (req, res) => invokeTool(req, res, 'compose_music', (r) => ({ gameId: r.params.id, moods: r.body?.moods, mood: r.body?.mood, seed: r.body?.seed, bars: r.body?.bars })));
  router.post('/:id/undo', (req, res) => invokeTool(req, res, 'undo_redo', (r) => ({ gameId: r.params.id, action: 'undo' })));
  router.post('/:id/redo', (req, res) => invokeTool(req, res, 'undo_redo', (r) => ({ gameId: r.params.id, action: 'redo' })));
  router.get('/:id/history', (req, res) => invokeTool(req, res, 'undo_redo', (r) => ({ gameId: r.params.id, action: 'history' })));
  router.post('/:id/build', (req, res) => invokeTool(req, res, 'build_playable', (r) => ({ gameId: r.params.id, inline: r.body?.inline !== false })));
  // Serve the standalone HTML build directly so it can be opened in a browser
  // or downloaded without a second round-trip.
  router.get('/:id/playable', async (req, res) => {
    try {
      const game = await gameService.getById(req.params.id);
      if (!game) return res.status(404).json({ ok: false, error: 'Game not found' });
      const built = await buildPlayableHtml(game);
      if (!built.ok) return res.status(500).json({ ok: false, error: built.error });
      res.type('text/html; charset=utf-8').send(built.html);
    } catch (err) {
      res.status(500).json({ ok: false, error: publicError(err) });
    }
  });

  // ---- By-id endpoints (must come after tool-backed sub-routes) ----
  router.get('/:id', c.getById);
  router.put('/:id', c.update);
  router.patch('/:id', c.update);
  router.post('/:id/run', c.run);
  router.post('/:id/publish', c.publish);
  router.post('/:id/multiplayer', c.setMultiplayer);
  router.delete('/:id', c.remove);

  return router;
}
