import { parentPort, workerData } from 'node:worker_threads';
import { createTrial, demoInput } from '../../web/src/gameplay/trials.js';
import { evolveRounds } from '../../web/src/gameplay/evolution.js';
import { coachPlay } from '../core/playCoach.js';
import { echoVoyage } from '../core/echoVoyage.js';

if (workerData.recordings) {
  const report = evolveRounds(workerData, workerData.recordings);
  report.advice = coachPlay(workerData, workerData.recordings, report);
  report.echo = echoVoyage(workerData.genre,workerData.recordings,report);
  parentPort.postMessage(report);
} else {
  const trial = createTrial(workerData, workerData.seed);
  while (!trial.ended) trial.record(demoInput(workerData.genre, trial.frame));
  parentPort.postMessage({ results: trial.results(), divergence: trial.divergence });
}
