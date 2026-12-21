/**
 * Version history routes - game state snapshot timeline.
 * Delegates to the version_history agent tool so the snapshot/restore/diff
 * logic stays in one place and the chat channel and HTTP API share behavior.
 */
import { Router } from 'express';

export function versionRoutes(agentService) {
  const router = Router();

  // GET /api/versions/:gameId - list snapshots timeline
  router.get('/:gameId', async (req, res, next) => {
    try {
      const { gameId } = req.params;
      const data = await agentService.runTool({
        toolName: 'version_history',
        args: { gameId, action: 'list' },
      });
      res.json({ ok: true, ...data });
    } catch (err) { next(err); }
  });

  // POST /api/versions/:gameId/snapshot - capture current state
  router.post('/:gameId/snapshot', async (req, res, next) => {
    try {
      const { gameId } = req.params;
      const { label } = req.body || {};
      const data = await agentService.runTool({
        toolName: 'version_history',
        args: { gameId, action: 'snapshot', label },
      });
      res.json({ ok: true, ...data });
    } catch (err) { next(err); }
  });

  // POST /api/versions/:gameId/:snapshotId/restore - restore a snapshot
  router.post('/:gameId/:snapshotId/restore', async (req, res, next) => {
    try {
      const { gameId, snapshotId } = req.params;
      const data = await agentService.runTool({
        toolName: 'version_history',
        args: { gameId, action: 'restore', snapshotId },
      });
      res.json({ ok: true, ...data });
    } catch (err) { next(err); }
  });

  // GET /api/versions/:gameId/:snapshotId/diff - diff snapshot vs current
  router.get('/:gameId/:snapshotId/diff', async (req, res, next) => {
    try {
      const { gameId, snapshotId } = req.params;
      const data = await agentService.runTool({
        toolName: 'version_history',
        args: { gameId, action: 'diff', snapshotId },
      });
      res.json({ ok: true, ...data });
    } catch (err) { next(err); }
  });

  return router;
}
