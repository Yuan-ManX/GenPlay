/**
 * Preferences routes - expose the cross-session user profile learned by
 * the artifact memory (favorite genres, themes, difficulty, style keywords).
 * Read-only: preferences are accumulated automatically from tool usage.
 */
import { Router } from 'express';

export function preferenceRoutes(agentService) {
  const router = Router();

  // GET /api/preferences - aggregated user preference profile
  router.get('/', async (req, res, next) => {
    try {
      const mem = agentService.agent?.artifactMemory;
      if (!mem) return res.json({ ok: true, preferences: null });
      const context = mem.creativityContext();
      const summary = mem.preferenceSummary();
      res.json({
        ok: true,
        preferences: context,
        summary,
      });
    } catch (err) { next(err); }
  });

  return router;
}
