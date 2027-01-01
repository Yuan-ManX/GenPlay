import { directCampaign } from '../core/campaignDirector.js';
import { branchConfig } from '../../shared/branchReplay.js';
import { studyLandings } from '../core/landingStudy.js';
import { proveLandings } from '../../web/src/gameplay/landingPilot.js';
import { studyBoard } from '../core/boardStudy.js';
import { proveBoard } from '../../web/src/gameplay/boardPilot.js';
import { studySprint } from '../core/sprintStudy.js';
import { verifySprint } from '../../web/src/gameplay/sprintPilot.js';
import { parentPort, workerData } from 'node:worker_threads';
import { createTrial, demoInput } from '../../web/src/gameplay/trials.js';
import { evolveRounds } from '../../web/src/gameplay/evolution.js';
import { coachPlay } from '../core/playCoach.js';
import { echoVoyage } from '../core/echoVoyage.js';
import { combineLandings, studyBranches } from '../core/branchStudy.js';
import { probeResonance } from '../core/resonanceProbe.js';
import { measureRecordings, studyOpening } from '../core/openingStudy.js';

const progress=data=>parentPort.postMessage({progress:data});
if (workerData.director) {
  parentPort.postMessage({campaign:directCampaign(workerData,progress)});
} else if (workerData.landingCheck) {
  parentPort.postMessage({proof:proveLandings(workerData.config,progress)});
} else if (workerData.boardCheck) {
  parentPort.postMessage({proof:proveBoard(workerData.genre,workerData.config,progress)});
} else if (workerData.sprintCheck) {
  parentPort.postMessage({proof:verifySprint(workerData.config,progress)});
} else if (workerData.branch) {
  const {genre,config,seed}=workerData;
  const {matched,returnMatched}=probeResonance(genre,config,seed,workerData.scene);
  parentPort.postMessage({matched,returnMatched,seed});
} else if (workerData.opening) {
  parentPort.postMessage(studyOpening(workerData,progress));
} else if (workerData.recordings) {
  const report = evolveRounds(workerData, workerData.recordings);
  if (workerData.genre==='platformer') Object.assign(report,studyLandings(workerData,progress));
  if (['snake','breakout'].includes(workerData.genre)) report.boardStudy=studyBoard(workerData,progress);
  if (workerData.genre==='racing') report.sprint=studySprint(workerData,progress);
  report.branches=studyBranches(workerData);
  if(!workerData.customRule && report.landings?.length) {
    report.combination=combineLandings(workerData,report.landings,report.branches);
  }
  if(!workerData.customRule && workerData.recordings.length>1) {
    const repairs=report.combination?.repairIds.map(i=>report.landings[i]);
    report.campaign=(repairs && directCampaign({...workerData,repairs},progress)) || directCampaign(workerData,progress);
  }
  if(workerData.repairs?.length) {
    const branch=report.branches[0];
    const proof=branch?.repairs && proveLandings(branchConfig(workerData.config,branch.rule,branch.repairs));
    if(!proof) {
      report.branches=[];
      report.repairIssue='组合未能保留所有落点或通过三关。';
    } else for(const edit of branch.repairs) edit.frames=proof.frames;
  }
  report.openingEvidence=measureRecordings(workerData);
  report.advice = coachPlay(workerData, workerData.recordings, report);
  report.echo = echoVoyage(workerData.genre,workerData.recordings,report);
  parentPort.postMessage(report);
} else {
  const trial = createTrial(workerData, workerData.seed);
  while (!trial.ended) trial.record(demoInput(workerData.genre, trial.frame));
  parentPort.postMessage({ results: trial.results(), divergence: trial.divergence });
}
