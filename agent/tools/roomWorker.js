import { parentPort, workerData } from 'node:worker_threads';
import { runRooms } from '../../web/src/gameplay/roomRun.js';
import { studyPatrols } from './patrolStudy.js';

// Keep the agent responsive to stop and steering during long pointer runs.
const guide=runRooms(workerData.config,(completed,total)=>{
  parentPort.postMessage({progress:{stage:'rooms',completed,total}});
});
const study=workerData.tunePatrols && studyPatrols(workerData.config,guide,(completed,total)=>{
  parentPort.postMessage({progress:{stage:'patrols',completed,total}});
});
parentPort.postMessage(study || {guide});
