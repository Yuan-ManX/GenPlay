// Keep creator-owned assets, controls and story data together. A new game
// gets its own identity, play history and local world slot.
export function campaignDraft(source,name,config) {
  const draft=structuredClone({...source,config});
  for(const key of ['id','createdAt','updatedAt','shareCode','lastRun','runCount','editLog']) delete draft[key];
  return {...draft,name,status:'draft',meta:{...draft.meta,
    resonanceOrigin:{id:source.id,version:source.updatedAt}}};
}
