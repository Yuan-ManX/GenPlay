import { parentPort, workerData } from 'node:worker_threads';
import { createTrial, demoInput } from '../../web/src/gameplay/trials.js';
import { evolveRounds } from '../../web/src/gameplay/evolution.js';
import { coachPlay } from '../core/playCoach.js';
import { echoVoyage } from '../core/echoVoyage.js';
import { studyBranches } from '../core/branchStudy.js';
import { probeResonance } from '../core/resonanceProbe.js';
import { measureRecordings, studyOpening } from '../core/openingStudy.js';

if (workerData.branch) {
  const {genre,config,seed}=workerData;
  const {matched,returnMatched}=probeResonance(genre,config,seed);
  parentPort.postMessage({matched,returnMatched,seed});
} else if (workerData.opening) {
  const progress=data=>parentPort.postMessage({progress:data});
  parentPort.postMessage(studyOpening(workerData,progress));
} else if (workerData.recordings) {
  const report = evolveRounds(workerData, workerData.recordings);
  report.branches=studyBranches(workerData);
  report.openingEvidence=measureRecordings(workerData);
  report.advice = coachPlay(workerData, workerData.recordings, report);
  report.echo = echoVoyage(workerData.genre,workerData.recordings,report);
  parentPort.postMessage(report);
} else {
  const trial = createTrial(workerData, workerData.seed);
  while (!trial.ended) trial.record(demoInput(workerData.genre, trial.frame));
  parentPort.postMessage({ results: trial.results(), divergence: trial.divergence });
}
