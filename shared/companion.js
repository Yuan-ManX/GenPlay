import { companionChannels, companionEases, companionPalettes, companionStates, isCompanion, makeCompanion, validCompanionClip } from '../web/src/gameplay/companion.js';

const integer=(minimum,maximum)=>({type:'integer',minimum,maximum});
const choice=values=>({type:'string',enum:Object.keys(values)});
const record=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const pose=record({at:integer(0,100),...Object.fromEntries(
  Object.entries(companionChannels).map(([name,[,low,high]])=>[name,integer(low,high)]),
)});
const clip=record({duration:integer(12,150),ease:choice(companionEases),
  keys:{type:'array',minItems:2,maxItems:8,items:pose}});
const palette=choice(companionPalettes);
export const companionSchema=record({palette,clips:record(Object.fromEntries(Object.keys(companionStates).map(k=>[k,clip])))});

// The model describes a change. The plan stores a complete, editable snapshot.
export const motionFields={palette,energy:{type:'string',enum:['gentle','normal','snappy']},
  event:choice(companionStates),duration:integer(12,150),clip};
export const motionRequest=record(motionFields,[]);

export function composeMotion(existing,{palette,energy,event,duration,clip}) {
  if (((clip || duration!=null) && !event) || (clip && !validCompanionClip(clip))) return null;
  const current=isCompanion(existing) ? existing : makeCompanion();
  const clips={...current.clips};
  if (energy) {
    const defaults=makeCompanion(current.palette,energy).clips;
    for (const key of event ? [event] : Object.keys(clips)) {
      clips[key]={...clips[key],duration:defaults[key].duration};
    }
  }
  if (clip) clips[event]=clip;
  if (duration!=null) clips[event]={...clips[event],duration};
  const spec={palette:palette ?? current.palette,clips};
  return isCompanion(spec) ? spec : null;
}
