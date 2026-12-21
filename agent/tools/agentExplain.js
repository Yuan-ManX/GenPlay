import {toolLabel} from '../../shared/genplay.js';

// Report observable actions and outcomes only. Internal arguments can contain
// full project configurations, generated assets and unpublished content.
function summarizeTrace(trace) {
  if (!trace?.steps?.length) return '当前会话还没有可以回顾的操作。';
  return trace.steps.map((s,i)=>{
    const label = s.background ? '自动复测' : toolLabel(s.tool);
    const time = Number.isFinite(s.durationMs) ? ' · ' + s.durationMs + ' ms' : '';
    const detail = (s.ok ? s.summary : s.error || s.summary) || '';
    return (i+1) + '. ' + label + ' · ' + (s.ok ? '完成' : '未完成') + time + (detail ? '\n' + detail : '');
  }).join('\n');
}

function capabilitySummary() {
  return [
    '· 创作计划　先排步骤，再逐项修改、执行或续做。',
    '· 玩法设计　创建游戏、配置物理与难度、编排角色和剧情。',
    '· 一局三变　录下自己的操作，在三种手感之间同步回放。',
    '· 一招之差　试算改变一次操作能否改写结局。',
    '· 回声航路　让每局操作变成有旋律的章节。',
    '· 交付前检查　引擎试玩、检查脚本和无障碍体验、导出可玩版本。',
  ].join('\n');
}

export function agentExplainTool(services = {}) {
  return {
    name: 'agent_explain',
    description:'查看 GenPlay 的创作能力或上一轮实际执行的步骤、结果与耗时。',
    parameters: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['last', 'capabilities'], description: 'last = prior decision trace (default); capabilities = list all agent tools' },
      },
    },
    async execute({ sessionId, scope = 'last' }) {
      // Access services lazily so late-bound references (orchestrator, tools)
      // injected after registry construction are visible at execution time.
      const { orchestrator, tools } = services;
      const toolNames = tools?.listNames?.() || [];

      if (scope === 'capabilities') {
        const list = capabilitySummary();
        return {
          ok: true,
          summary: `GenPlay Agent · ${toolNames.length} 项创作工具\n${list}`,
          scope: 'capabilities',
          toolCount: toolNames.length,
          toolNames,
          editorActions: [
            { type: 'studio:show-capabilities', payload: { toolNames, count: toolNames.length } },
          ],
        };
      }

      // scope === 'last'
      const trace = orchestrator?.getLastTrace?.(sessionId);
      const name = orchestrator?.getLastIntent?.(sessionId)?.name;
      const intent = name ? {name} : null;

      const traceText = summarizeTrace(trace);
      const stepCount = trace?.steps?.length || 0;
      const okCount = trace?.steps?.filter((s) => s.ok).length || 0;

      const summary = stepCount
        ? 'GenPlay · 上次创作完成 ' + okCount + '/' + stepCount + ' 项操作。\n' + traceText
        : traceText;

      return {
        ok: true,
        summary,
        intent,
        trace,
        stepCount,
        okCount,
        editorActions: [
          { type: 'studio:show-explanation', payload: { sessionId, intent, trace } },
        ],
      };
    },
  };
}
