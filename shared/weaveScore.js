import { weaveMarks, weaveNotes } from '../web/src/gameplay/weave.js';

export const melodyField = {
  type:'string',maxLength:60,
  description:'3 to 12 space-separated notes from '+weaveNotes.join(' ')+'. Each note becomes a star.',
};

// Invert the playable pitch mapping. The top note is clamped by the canvas.
const pitches = new Map(weaveNotes.map((note,i)=>[note,Math.max(15,82-i*10)]));

export function melodyRoute(text) {
  if (typeof text!=='string') return null;
  const notes = text.trim().toUpperCase().split(/[\s,，-]+/);
  if (notes.length<3 || notes.length>12 || notes.some(n=>!pitches.has(n))) return null;
  return notes.map((note,i)=>[Math.round(12+78*i/(notes.length-1)),pitches.get(note)]);
}

// A dependency chain must start with an unconditional source. This catches
// circular locks without claiming that a player can reach every chapter.
export function missingMarks(rules) {
  const available = new Set();
  for (let i=0;i<Object.keys(weaveMarks).length;i++) {
    const before = available.size;
    for (const {remember,requires} of rules) {
      if (remember && (!requires || available.has(requires))) available.add(remember);
    }
    if (available.size===before) break;
  }
  return Object.keys(weaveMarks).filter(key=>!available.has(key) && rules.some(r=>r.requires===key));
}

export function scoreProblem(rules,melody) {
  if (melody!==undefined && !melodyRoute(melody)) return '请使用 3 至 12 个音符，例如 C4 E4 G4 C5。';
  const missing = missingMarks(rules);
  return missing.length ? '缺少可独立获得的印记：'+missing.map(key=>weaveMarks[key]).join('、') : null;
}
