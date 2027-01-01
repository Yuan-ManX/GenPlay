import {isPhaseSet} from './phaseGrid.js';

export const mountainNames=['浮云谷','落霞峰','月光崖'];
export const roomNames=['林间门廊','水晶回廊','守卫大厅','日蚀神殿'];
export const refitNames=['僚机','超频','装甲'];

export function practiceStages(genre,config) {
  if(genre==='platformer') return mountainNames;
  if(genre==='shooter') return ['敌群','敌群','敌群'];
  if(genre==='adventure') return isPhaseSet(config?.phaseRooms) ? config.phaseRooms.map(()=> '双相遗迹') : roomNames;
  return [];
}

export function recordingScope(genre,practice) {
  if(!practice) return;
  if(genre==='shooter') return practice.stage+(practice.boss?'.boss':'.wave');
  return String(practice.stage);
}

export function scopeStart(genre,scope,recorded) {
  if(!scope) return recorded;
  const stage=Number(scope[0]);
  if(genre!=='shooter') return {stage};
  return {stage,boss:scope.endsWith('.boss') || (!scope.includes('.') && !!recorded?.boss),
    kit:recorded?.stage===stage ? recorded.kit : Array(stage-1).fill(0)};
}

// A rehearsal describes only a stage and legitimate loadout choices. The
// engine constructs a fresh world and never accepts a recording's game state.
export function practiceStart(genre,config,start) {
  if(start===undefined) return;
  const stages=practiceStages(genre,config);
  if(!Number.isInteger(start?.stage) || start.stage<1 || start.stage>stages.length) {
    throw new Error('录制起点不可用，请重新选择。');
  }
  const {stage}=start;
  if(genre!=='shooter') return stage===1 ? undefined : {stage};
  const {boss=false,kit=[]}=start;
  if(typeof boss!=='boolean' || !Array.isArray(kit) || kit.length!==stage-1 ||
    !kit.every(i=>Number.isInteger(i) && i>=0 && i<refitNames.length)) {
    throw new Error('录制起点不可用，请重新选择。');
  }
  return stage===1 && !boss ? undefined : {stage,boss,kit:[...kit]};
}
