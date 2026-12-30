// Candidates arrive in the genre's preference order after matching every
// recorded input. Keep the recommendation and at most two distinct durations.
export function selectLayouts(candidates,verify) {
  let primary,shorter,longer;
  for (const candidate of candidates) {
    // Never trade a rescued run or a completed route for a different duration.
    if (primary && primary.trials.some(({after},i)=>{
      const status=candidate.trials[i].after.status;
      return after.status==='通关' ? status!=='通关' : after.status!=='结束' && status==='结束';
    })) continue;
    const checked=verify(candidate);
    if (!checked) continue;
    const {runs,...details}=checked;
    const meanFrames=runs.reduce((total,r)=>total+r.frames,0)/runs.length;
    const option={...candidate,...details,meanFrames};
    if (!primary) {
      primary={...option,pace:'recommended'};
      continue;
    }
    // Half a second at 60 Hz keeps nearly identical replays out of the picker.
    if (meanFrames<=primary.meanFrames-30 && (!shorter || meanFrames<shorter.meanFrames)) {
      shorter={...option,pace:'shorter'};
    }
    if (meanFrames>=primary.meanFrames+30 && (!longer || meanFrames>longer.meanFrames)) {
      longer={...option,pace:'longer'};
    }
  }
  if (!primary) return null;
  return {...primary,alternatives:[shorter,longer].filter(Boolean)};
}
