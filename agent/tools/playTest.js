import {publicError} from '../../shared/errors.js';
import { Worker } from 'node:worker_threads';

export function simulate(workerData, signal, onProgress) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = new Worker(new URL(workerData.roomCheck ? './roomWorker.js' : workerData.compare ? './trialWorker.js' : './playTestWorker.js', import.meta.url), {
      workerData, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 64 },
    });
    const timer = setTimeout(() => {
      reject(new Error('试玩超时，请检查关卡规模或引擎循环'));
      worker.terminate();
    }, 3000);
    const cancel=()=>{
      clearTimeout(timer);
      reject(signal.reason);
      worker.terminate();
    };
    signal?.addEventListener('abort',cancel,{once:true});
    worker.on('message', data=>{
      if (data?.progress) {
        if (!signal?.aborted) onProgress?.(data.progress);
      } else resolve(data);
    });
    worker.once('error', reject);
    worker.once('exit', () => {
      signal?.removeEventListener('abort',cancel);
      clearTimeout(timer);
      reject(new Error('试玩引擎未返回结果'));
    });
  });
}

export async function checkGameplay(game, duration = 10, seed = 42, signal) {
  if (!Number.isFinite(duration) || duration < 1 || duration > 30) {
    throw new Error('试玩时长应在 1 至 30 秒之间');
  }
  const report = await simulate({ genre: game.genre, config: game.config || {}, duration, seed: seed >>> 0 }, signal);
  report.status = { running: '仍在运行', over: '已结束', won: '已通关', invalid: '数值异常' }[report.outcome];
  return report;
}

export function playTestTool({ gameService }) {
  return {
    name: 'play_test',
    description: 'Run a headless gameplay simulation and report events, score, duration and potential issues. No LLM required.',
    parameters: {
      type: 'object',
      properties: {
        gameId: { type: 'string' },
        duration: { type: 'number', minimum: 1, maximum: 30, description: 'Simulated seconds (default 10)' },
        seed: { type: 'number', description: 'RNG seed for determinism' },
      },
      required: ['gameId'],
    },
    async execute({ gameId, duration = 10, seed, signal }) {
      if (!gameService) return { ok: false, error: 'Game service not ready' };
      if (!gameId) return { ok: false, error: 'gameId is required' };

      const game = await gameService.getById(gameId);
      if (!game) return { ok: false, error: `Game not found: ${gameId}` };

      return testSnapshot(game,duration,seed,gameId,signal);
    },
  };
}

// Reuse the exact configuration captured by a run, even during editor updates.
export async function testSnapshot(game, duration, seed, gameId = game.id, signal) {
  let report;
  try {
    report = await checkGameplay(game, duration, seed, signal);
  } catch (err) {
    return { ok: false, error: publicError(err) };
  }
  const { frames, score, issues, outcome, status } = report;
  if (report.resonance) report.resonance.sourceVersion=game.updatedAt ?? null;
  return {
    ok: outcome !== 'invalid', gameId, ...report,
    summary: `引擎试玩 ${frames} 帧，${status}，得分 ${score}，发现 ${issues.length} 项问题` +
      (report.resonance ? `。固定输入触发共鸣 ${report.resonance.hits} 次，独立试跑 ${report.resonance.matched}/3 组触发，模拟重访 ${report.resonance.returnMatched}/3 组触发` : '') +
      (report.ruleHits ? `。固定输入触发 ${report.ruleHits.filter(r=>r.hits).length}/${report.ruleHits.length} 条规则` : '') +
      (report.returnTrial ? `。独立双局试演中，第二局触发 ${report.returnTrial[1]?.unlocked.length ?? 0} 种记忆` : '') +
      (report.voyage ? `。航路试演 ${report.voyage.filter(v=>v.reached).length}/${report.voyage.length} 次按预期归港` : ''),
    editorActions: [{ type: 'studio:show-playtest', gameId, payload: report }],
  };
}
