// A pace describes the mean of full automatic runs. It is not an
// estimate of player speed, nor a difficulty rating.
export const paceLabels={recommended:'推荐方案',shorter:'较短试跑',longer:'较长试跑'};
export const paceSchema={type:'string',enum:Object.keys(paceLabels),
  description:'With fromReplay only. Choose a measured alternative by mean full test duration. Default recommended.'};

export function layoutChoices(study) {
  if (!study) return [];
  const {alternatives=[],...primary}=study;
  // Studies saved before pace selection have a single recommendation.
  return [{pace:'recommended',...primary},...alternatives];
}

export function paceSummary(study) {
  return layoutChoices(study).map(({pace,meanFrames,rescued})=>({pace,meanFrames,rescued}));
}
