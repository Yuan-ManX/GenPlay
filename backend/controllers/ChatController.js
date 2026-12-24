import {publicError} from '../../shared/errors.js';
export class ChatController {
  constructor(agentService) {
    this.service = agentService;
  }

  chat = async (req, res, next) => {
    try {
      const { message, sessionId, selectedGameId } = req.body;
      const result = await this.service.chat({ sessionId, message, selectedGameId, planId:req.body.planId, planEdit:req.body.planEdit });
      res.json({ ok: true, ...result });
    } catch (err) { next(err); }
  };

  /**
   * SSE streaming chat. Pushes lifecycle events (plan / tool_start / tool_end /
   * reply / done) to the client as they happen so the frontend can render the
   * agent's reasoning + tool trace in realtime, then closes the stream.
   */
  stream = async (req, res, next) => {
    try {
      const { message, sessionId, selectedGameId } = req.body;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      const sid = sessionId || this.service.newSession();
      res.write(`event: hello\ndata: ${JSON.stringify({ ok: true, sessionId:sid })}\n\n`);
      const send = (type, data) => {
        try { res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`); } catch (_) {}
      };
      const controller = new AbortController();
      res.once('close', () => controller.abort());
      const result = await this.service.chatStream({
        signal: controller.signal, selectedGameId,
        sessionId:sid, planId:req.body.planId, planEdit:req.body.planEdit,
        message,
        onEvent: (ev) => send(ev.type, ev.type==='tool_start' ? {type:ev.type,tool:ev.tool} : ev),
      });
      // Final consolidated payload so non-SSE-aware clients still get the full result.
      send('result', { ok: true, ...result });
      res.write(`event: end\ndata: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    } catch (err) {
      try {
        res.write(`event: error\ndata: ${JSON.stringify({ ok: false, error: publicError(err) })}\n\n`);
      } catch (_) {}
      try { res.end(); } catch (_) {}
      if (!res.headersSent) next(err);
    }
  };

  rehearse = async (req,res,next) => {
    const controller=new AbortController();
    res.once('close',()=>controller.abort());
    try {
      const result=await this.service.rehearse(req.body,controller.signal);
      if (!controller.signal.aborted) res.status(result.ok ? 200 : 409).json(result);
    } catch(error) { next(error); }
  };

  steer = (req,res) => {
    const accepted=this.service.steer(req.body);
    res.status(accepted ? 202 : 409).json({ok:accepted});
  };

  listTools = async (req, res, next) => {
    try {
      res.json({ ok: true, tools: this.service.listTools() });
    } catch (err) { next(err); }
  };

  listSessions = async (req, res, next) => {
    try {
      res.json({ ok: true, sessions: this.service.listSessions() });
    } catch (err) { next(err); }
  };

  getSession = async (req, res, next) => {
    try {
      const session = this.service.getSession(req.params.id);
      if (!session) return res.status(404).json({ ok: false, error: '会话不存在' });
      res.json({ ok: true, session });
    } catch (err) { next(err); }
  };

  reset = async (req, res, next) => {
    try {
      this.service.reset(req.params.id);
      res.json({ ok: true });
    } catch (err) { next(err); }
  };

  deleteSession = async (req, res, next) => {
    try {
      this.service.reset(req.params.id);
      res.json({ ok: true, deleted: req.params.id });
    } catch (err) { next(err); }
  };
}
