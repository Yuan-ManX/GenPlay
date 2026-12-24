import {publicError} from '../../shared/errors.js';
import { Router } from 'express';
import { ChatController } from '../controllers/ChatController.js';
import { validateBody } from '../middlewares/validate.js';

export function chatRoutes(agentService) {
  const router = Router();
  const c = new ChatController(agentService);

  router.get('/tools', c.listTools);
  router.get('/sessions', c.listSessions);
  // Long-term memory recall endpoint (wraps the recall_memory agent tool).
  const recall = async (req, res) => {
    const params = req.method === 'POST' ? (req.body || {}) : req.query;
    try {
      const result = await agentService.runTool({
        toolName: 'recall_memory',
        args: {
          query: params.q || '',
          scope: params.scope || 'all',
          limit: Number(params.limit) || 6,
        },
        sessionId: params.sessionId,
      });
      res.json(result.result);
    } catch (err) {
      res.status(500).json({ ok: false, error: publicError(err) });
    }
  };
  router.post('/memory/recall', recall);
  router.get('/memory/recall', recall);
  router.get('/sessions/:id', c.getSession);
  router.post('/sessions/:id/reset', c.reset);
  router.delete('/sessions/:id', c.deleteSession);
  router.post('/', validateBody({ required: ['message'] }), c.chat);
  // SSE streaming chat: lifecycle events (plan/tool_start/tool_end/reply/done).
  router.post('/rehearse', validateBody({ required:['sessionId','planId'] }), c.rehearse);
  router.post('/steer', validateBody({ required:['sessionId','turnId','message'] }), c.steer);
  router.post('/stream', validateBody({ required: ['message'] }), c.stream);

  return router;
}
