/**
 * AgentService - 连接 Agent 核心层与后端的数据服务
 * 将游戏数据服务注入 Agent 工具链，实现三层无缝联动。
 * 新增：/editor/action 通道，让前端也可以直接通过 Agent 工具签名对编辑器
 * 执行原子操作（与 Agent 对话内部工具共享同一条执行链路）。
 */
import { rehearsePlan } from '../../agent/core/planRehearsal.js';
import { createAgent } from '../../agent/index.js';
import { MemoryStore } from '../../agent/core/memory.js';
import path from 'node:path';
import config from '../config/index.js';

export class AgentService {
  constructor(gameService, {memory} = {}) {
    this.gameService = gameService;
    // Persist conversation memory so recall_memory survives process restarts.
    this.memory = memory ?? new MemoryStore(40, 30, {
      persistPath: path.join(config.dataDir, 'agent-memory.json'),
    });
    this.agent = createAgent({
      gameService,
      memory: this.memory,
      provider: {
        apiKey: config.llm.apiKey || undefined,
        baseURL: config.llm.baseURL || undefined,
        model: config.llm.model || undefined,
      },
    });
  }

  rehearse(request,signal) {
    return rehearsePlan(this.agent,request,signal);
  }

  steer(request) {
    return this.agent.directions.submit(request);
  }

  async chat({ sessionId, message, selectedGameId, planId, planEdit }) {
    const sid = sessionId || this.newSession();
    const result = await this.agent.handleMessage({ sessionId: sid, message, selectedGameId, planId, planEdit });
    return { ...result, sessionId: sid };
  }

  /**
   * Streaming chat: forwards lifecycle events from the orchestrator to an
   * onEvent callback so the SSE endpoint can push them to the frontend in
   * realtime (plan, tool_start, tool_end, reply, done).
   */
  async chatStream({ sessionId, message, selectedGameId, onEvent, signal, planId, planEdit }) {
    const sid = sessionId || this.newSession();
    const result = await this.agent.handleMessage({ sessionId: sid, message, selectedGameId, onEvent, signal, planId, planEdit });
    return { ...result, sessionId: sid };
  }

  /**
   * Execute a raw agent tool by name + args (bypasses planner & reasoning loop).
   * Used by /api/editor/action for frontend-driven studio operations that want
   * shared tool semantics and editorActions.
   */
  async runTool({ toolName, args = {}, sessionId }) {
    const sid = sessionId || this.newSession();
    const raw = await this.agent.runEditorTool(toolName, args, sid);
    const result = { sessionId: sid, tool: toolName, result: raw, editorActions: raw.editorActions || [] };
    // Broadcast tool outcome to any WebSocket subscriber of this session
    // so the studio reflects live changes without the client polling.
    if (typeof this.broadcast === 'function') {
      this.broadcast(`session:${sid}`, {
        type: 'tool_result',
        tool: toolName,
        ok: raw.ok,
        summary: raw.summary || null,
        editorActions: result.editorActions,
      });
    }
    return result;
  }

  newSession() {
    return 'sess_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  listSessions() {
    // Enrich raw session entries with memory-backed metadata so the
    // frontend sidebar can render previews, intent counts, and timestamps
    // without a second round-trip per session.
    return this.memory.list().map(({sessionId:id}) => {
      const mem = this.getSession(id);
      const messages = mem?.messages || [];
      const lastUser = [...messages].reverse().find((m) => m.role === 'user');
      const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
      const intents = mem?.intents || [];
      const task = messages.findLast(m => m.meta?.creationPlan)?.meta.creationPlan;
      const distinctTools = Array.from(new Set(intents.map((i) => i.name)));
      return {
        id,
        planProgress: task && !['completed','cancelled'].includes(task.status)
          ? (task.gameName || '创作计划') + ' · 已完成 ' + task.steps.filter(s=>s.status==='done').length + '/' + task.steps.length
          : undefined,
        messageCount: messages.length,
        currentGameId: mem.currentGameId,
        updatedAt: mem.updatedAt,
        createdAt: mem.createdAt || mem.updatedAt,
        summary: mem?.summary || '',
        intents: distinctTools,
        lastUserPreview: lastUser?.content?.slice(0, 80) || '',
        lastAssistantPreview: lastAssistant?.content?.slice(0, 80) || '',
      };
    }).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }

  getSession(id) {
    const mem = this.memory.getSession(id);
    if (!mem.createdAt) return null;
    const task = this.memory.getPlan(id);
    let currentGameId = this.agent.detectFocusGameId(mem) || task?.gameId || null;
    // A process may have stopped between two actions, before the assistant
    // reply was recorded. Show the newer checkpoint without replaying it.
    const last = mem.messages.findLast(m => m.meta?.creationPlan);
    if (task && last?.meta.creationPlan.revision !== task.revision) {
      currentGameId = task.gameId || currentGameId;
      const {version,...creationPlan} = task;
      mem.messages.push({role:'assistant',content:'已找回创作进度，请核对当前作品。',meta:{creationPlan}});
    }
    return {...mem,id,currentGameId,updatedAt:new Date(mem.updatedAt).toISOString()};
  }

  reset(sessionId) {
    this.agent.reset(sessionId);
  }

  listTools() {
    return this.agent.tools.describe();
  }
}
