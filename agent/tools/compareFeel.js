import { fieldError } from '../core/actionContract.js';
import { branchSchema, ruleProblem } from '../../shared/campaignDesign.js';
import { validScope } from '../../web/src/gameplay/resonance.js';
import { practiceStart } from '../../web/src/gameplay/practice.js';
import { randomUUID } from 'node:crypto';
import { simulate } from './playTest.js';
import { supportsTrial, trialSeed } from '../../web/src/gameplay/trials.js';
import { maxRounds, validRounds } from '../../web/src/gameplay/evolution.js';

function roundSummary(report) {
  const lines = ['三局定手感 · 已录 ' + report.rounds.length + ' 局，每局试算 ' + report.candidates + ' 档'];
  for (const lane of report.results.slice(1)) {
    const stats = report.stability[lane.key];
    lines.push(lane.title + '（' + lane.label + ' ' + lane.value + '）相对原版改善 ' +
      stats.improved + ' 局，持平 ' + stats.same + ' 局，退步 ' + stats.worse + ' 局');
  }
  report.rounds.forEach(({ results, divergence }, index) => {
    const scores = results.map(r => r.title + ' ' + r.score + ' 分·' + r.status).join('，');
    lines.push('第 ' + (index + 1) + ' 局 · ' + scores + (divergence ? '，首次分歧在第 ' + divergence + ' 帧' : '，分数与胜负一致'));
  });
  lines.push('优先减少退步局数。结果仅覆盖已录操作，原作未改动。');
  return lines.join('\n');
}

export function compareFeelTool({ gameService, memory }) {
  // Retain the summary and derived score, never the recording.
  const recent = new Map();
  return {
    name: 'compare_feel',
    clearSession(sessionId) {
      for (const [key, entry] of recent) if (entry.sessionId === sessionId) recent.delete(key);
    },
    description: '一局三变。demo 演示三种手感，record 打开玩家录制，recap 回顾实玩，guide 查看分支建议，echo 打开这组实玩生成的回声航路试演。只读，支持射击、冒险、平台跳跃、赛车、打砖块、贪吃蛇。',
    parameters: {
      type: 'object', required: ['gameId'], additionalProperties:false,
      properties: {
        gameId: { type: 'string' }, seed: { type: 'integer', minimum: 0, maximum: 4294967295 },
        mode: { type:'string', enum:['demo','record','recap','guide','echo'] },
      },
    },
    async execute({ gameId, seed = trialSeed, mode = 'demo', sessionId, recording, signal, onProgress }) {
      const game = await gameService.getById(gameId);
      if (!game) return { ok: false, error: '未找到要对比的作品' };
      if (!supportsTrial(game.genre)) return { ok: false, error: '一局三变支持射击、冒险、平台跳跃、赛车、打砖块和贪吃蛇。当前作品可以使用自动试玩。' };
      const cacheKey = JSON.stringify([sessionId,gameId]);
      if (mode === 'recap' || mode === 'guide' || mode === 'echo') {
        const last = recent.get(cacheKey);
        if (!last || last.updatedAt !== game.updatedAt) return { ok:false, error:'当前会话没有这个版本的实玩记录，请先录一局并选择「用这局进化」。' };
        if (mode === 'echo') {
          if (!last.echo) return {ok:false,error:'每局至少录满 1 秒，才能织成回声航路。请重新录一组。'};
          return { ok:true, gameId, readOnly:true, summary:last.echo.summary + ' 试演不会自动保存。',
            editorActions:[{ type:'studio:trial', gameId, payload:{updatedAt:game.updatedAt,echo:structuredClone(last.echo)} }] };
        }
        return { ok:true, gameId, readOnly:true, summary:mode === 'guide' ? last.guide : last.summary };
      }
      if (mode === 'record') return {
        ok:true, gameId, readOnly:true, summary:'已打开实玩录制。开始后操作原版，选择「用这局进化」对比两个新分支。',
        editorActions:[{ type:'studio:trial', gameId, payload:{ seed, updatedAt:game.updatedAt, record:true } }],
      };

      let recordings;
      if (recording !== undefined) {
        if (!recording?.updatedAt || recording.updatedAt !== game.updatedAt) return { ok:false, error:'原作已更新，请重新打开录制。' };
        const previous = recording.previous ?? [];
        if (!Array.isArray(previous) || previous.length >= maxRounds) return { ok:false, error:'每组最多录制三局。' };
        recordings = [...previous, { seed, tape:recording.tape, practice:recording.practice }];
        if (!validRounds(game.genre, recordings)) return { ok:false, error:'每局需 1 至 600 帧有效操作，各局种子不能重复。' };
        try {
          recordings=recordings.map(({seed,tape,practice})=>({
            seed,tape,practice:practiceStart(game.genre,game.config,practice),
          }));
        } catch(error) { return {ok:false,error:error.message}; }
      }
      const customRule=recording?.rule;
      const repairIds=recording?.repairIds ?? [];
      const invalidRepairs={ok:false,error:'请重新选择要合并的落点。'};
      if(!Array.isArray(repairIds) || repairIds.length>3 ||
        (repairIds.length && (game.genre!=='platformer' || !customRule))) return invalidRepairs;
      let repairs;
      const outdated=()=>!recording?.replayId ||
        memory?.getReplay(sessionId,gameId,game.updatedAt)?.id!==recording.replayId;
      if(customRule!==undefined) {
        if(outdated()) return {ok:false,error:'录制已更新，请重新查看回放。'};
        if(repairIds.length) {
          const group=memory.getReplay(sessionId,gameId,game.updatedAt);
          repairs=repairIds.map(i=>Number.isInteger(i) && group.landings?.[i]);
          if(repairs.some(v=>!v) || new Set(repairs.map(v=>v.stage+'.'+v.platform)).size!==repairs.length) return invalidRepairs;
        }
        if(!validScope(game.genre,customRule?.scope,game.config.phaseRooms?.length) || fieldError(branchSchema,customRule) || ruleProblem(game.genre,customRule) || !customRule.returnChain) {
          return {ok:false,error:'当前回放没有验证过这个分支。'};
        }
      }
      const {openingEvidence,...report} = await simulate({ genre: game.genre, config: game.config, seed: seed >>> 0, compare: true, recordings,customRule,repairs },signal,onProgress);
      if(customRule!==undefined) {
        if(outdated()) return {ok:false,error:'录制已更新，请重新查看回放。'};
        if(report.repairIssue) return {ok:false,error:report.repairIssue};
        if(!report.branches.length) return {ok:false,error:'当前回放没有验证过这个分支。'};
      }
      const { results, divergence } = report;
      const detail = results.map(r => `${r.title}（${r.label} ${r.value}）得 ${r.score} 分，${(r.frame / 60).toFixed(2)} 秒时${r.status}`);
      const pivot = divergence ? `第 ${divergence} 帧首次出现分数或胜负差异。` : '本次分数和胜负一致，可以接手再试。';
      if (recording) {
        const recap = report.rounds.length > 1 ? roundSummary(report) : [`实玩进化 · ${report.frames} 帧，操作 ${report.activeFrames} 帧，试算 ${report.candidates} 个方案`,
          ...detail, pivot, '只比较这次操作。原作未改动。'].join('\n');
        const { advice } = report;
        const guide = advice.text + '\n' + (advice.move ? '一招之差 · 原版试演　' : '') + advice.next;
        const summary = recap + '\n' + guide;
        report.canCompose=['platformer','shooter','adventure'].includes(game.genre) && game.config?.resonance?.mode!=='off';
        const replayId=(report.canCompose || openingEvidence || report.branches.length || report.sprint || report.boardStudy || report.landings?.length) && sessionId && memory?.rememberReplay ? randomUUID() : undefined;
        if (sessionId) {
          if (openingEvidence && replayId) openingEvidence.id=replayId;
          memory?.rememberReplay?.(sessionId,gameId,recording.updatedAt,openingEvidence,report.branches,replayId,report.sprint,report.boardStudy,report.landings,report.combination,report.campaign);
          recent.delete(cacheKey);
          recent.set(cacheKey, { sessionId, updatedAt:game.updatedAt, summary, guide, echo:structuredClone(report.echo) });
          if (recent.size > 64) recent.delete(recent.keys().next().value);
        }
        return { ok:true, gameId, readOnly:true, summary, ...report, replayId,canStudyOpening:!!openingEvidence };
      }
      return {
        ok: true, gameId, results, divergence, readOnly: true,
        summary: ['一局三变 · 同步试玩', ...detail, pivot, '原作未改动。'].join('\n'),
        editorActions: [{ type: 'studio:trial', gameId, payload: { seed: seed >>> 0, updatedAt: game.updatedAt } }],
      };
    },
  };
}
