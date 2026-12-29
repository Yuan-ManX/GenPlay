// Evaluate a shot from the recorded event clock. No damping state leaks
// across a cut, a backwards seek or a handoff to live controls.
export function roomShot(view,guide,frame,reduced=false,player) {
  if (!view || reduced || view.move==='still' || !guide.beats?.length) return null;
  const events=guide.beats;
  const next=events.findIndex(e=>e.frame>frame);
  const last=next<0 ? events.at(-1) : events[next-1];
  const first=events.find(e=>e.room===last.room);
  const end=events.find(e=>e.room>last.room)?.frame ?? guide.frames;
  const progress=(frame-first.frame)/Math.max(1,end-first.frame);
  const center=Math.max(-22,Math.min(22,view.yaw));
  const yaw=center+Math.cos(progress*Math.PI)*10*(last.room%2 ? -1 : 1);
  if (view.move==='glide') return {...view,yaw};
  const target=next>=0 && events[next].room===last.room ? events[next] : last;
  const time=Math.min(1,(frame-last.frame)/Math.max(1,target.frame-last.frame));
  const blend=time*time*(3-2*time);
  const focus=key=>{
    const aim=last[key]+(target[key]-last[key])*blend;
    if (!player) return aim;
    // A long detour around a wall can take the player away from the
    // straight line between objectives. Keep the actor in frame.
    const position=player[key]+12;
    return Math.max(position-58,Math.min(position+58,aim));
  };
  // Ease into a pickup before it happens. Overlapping pulses share a
  // maximum so a short burst of events never causes a sudden zoom.
  let pulse=0;
  for (const beat of events) {
    if (beat.room!==last.room || Math.abs(beat.frame-frame)>42) continue;
    const strength=beat.event==='hurt' || beat.event==='gem' ? .16 : .075;
    pulse=Math.max(pulse,strength*(1+Math.cos(Math.PI*(frame-beat.frame)/42))/2);
  }
  const zoom=1+.11*Math.sin(Math.PI*progress)+pulse;
  return {...view,yaw,focusX:focus('x'),focusY:focus('y'),zoom};
}
