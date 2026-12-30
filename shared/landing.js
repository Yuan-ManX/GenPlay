// The first stage keeps its numeric keys for existing projects.
export const islandKey=(stage,platform)=>stage===1 ? String(platform) : stage+'.'+platform;

export function landingParams({stage=1,platform,extend,checkpoint,mechanic='width',value}) {
  return {stage,platform,extend,checkpoint,mechanic,...(mechanic!=='width' && {value})};
}

export function landingConfig(config,option) {
  const {stage,platform,extend,checkpoint,mechanic,value}=landingParams(option);
  const base=config.platform || {};
  const key=islandKey(stage,platform);
  const island={...base.landings?.[key],extend,checkpoint};
  if(mechanic!=='width') island[mechanic]=value;
  return {...config,platform:{...base,landings:{...base.landings,[key]:island}}};
}

export const landingFields={
  stage:{type:'integer',minimum:1,maximum:3},
  platform:{type:'integer',minimum:1,maximum:12,description:'First island after spawn is 1. Only select a recorded miss.'},
  mechanic:{type:'string',enum:['width','lift','crumble','spring']},
  value:{type:'integer',minimum:-60,maximum:150,description:'Verified lift phase in frames, crumble lifetime in frames or spring strength in percent.'},
  extend:{type:'integer',minimum:0,maximum:96,description:'Total left extension in pixels from a verified option.'},
  checkpoint:{type:'boolean',description:'Add a retry flag only when requested and verified.'},
};
