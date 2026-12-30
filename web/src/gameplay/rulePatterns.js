import { validResonance } from './resonance.js';

// Carry the order of actions across campaigns, not any player's input.
const roles={
  platformer:['jump','gem','stomp','flag'],
  shooter:['pulse','supply','kill','graze'],
  adventure:['dash','crystal','stun'],
};
export function adaptPattern(pattern,genre) {
  if(!pattern || !Object.hasOwn(roles,pattern.genre) || !Object.hasOwn(roles,genre) ||
    !validResonance(pattern.genre,pattern.rule)) return null;
  const {chain,returnChain=chain,span,gift,returnGift,motion,color,cue,fxDelay=0,cueDelay=0,actorDelay=-1,cameraDelay=-1}=pattern.rule;
  const adapt=events=>events.map(event=>roles[genre][roles[pattern.genre].indexOf(event)]);
  const result={chain:adapt(chain),returnChain:adapt(returnChain),span,gift,returnGift,motion,color,cue,fxDelay,cueDelay,actorDelay,cameraDelay};
  return validResonance(genre,result) ? result : null;
}
