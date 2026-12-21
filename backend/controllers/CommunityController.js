import {publicError} from '../../shared/errors.js';
/**
 * CommunityController - REST endpoints for the community game gallery.
 * Lists published games, serves a game detail with comments, bumps play
 * counts, likes a work, and stores reader comments. Every endpoint delegates
 * to the manage_community agent tool so the REST surface and the chat agent
 * stay on one implementation.
 */

export class CommunityController {
  constructor(agentService) {
    this.agent = agentService;
  }

  _run = async (res, toolName, args, sessionId) => {
    try {
      const result = await this.agent.runTool({ toolName, args, sessionId });
      res.json(result.result);
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  };

  list = async (req, res) => {
    const { genre, sort = 'popular', search, limit = 20 } = req.query;
    return this._run(res, 'manage_community', {
      action: 'list',
      genre: genre || undefined,
      sort,
      search: search || undefined,
      limit: Number(limit) || 20,
    }, req.body?.sessionId);
  };

  detail = async (req, res) => {
    return this._run(res, 'manage_community', {
      action: 'detail', shareCode: req.params.id,
    }, req.body?.sessionId);
  };

  play = async (req, res) => {
    return this._run(res, 'manage_community', {
      action: 'play', shareCode: req.params.id,
    });
  };

  like = async (req, res) => {
    return this._run(res, 'manage_community', {
      action: 'like', shareCode: req.params.id,
    });
  };

  comments = async (req, res) => {
    return this._run(res, 'manage_community', {
      action: 'comments',
      shareCode: req.params.id,
      limit: Number(req.query.limit) || 50,
    });
  };

  addComment = async (req, res) => {
    const { author, text } = req.body || {};
    if (!text) return res.status(400).json({ error: 'text is required' });
    return this._run(res, 'manage_community', {
      action: 'comment', shareCode: req.params.id, author, text,
    }, req.body?.sessionId);
  };

  remix = async (req, res) => {
    const { name, tweak, shareCode } = req.body || {};
    return this._run(res, 'remix_game', {
      sourceGameId: req.params.id,
      shareCode,
      name,
      tweak,
    }, req.body?.sessionId);
  };
}
