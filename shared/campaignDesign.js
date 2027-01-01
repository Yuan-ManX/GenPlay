import { resonanceSeed, resonanceEvents, resonanceFields, validResonance } from '../web/src/gameplay/resonance.js';
import { getTemplate } from '../agent/templates/gameTemplates.js';
import { localAdjust } from './localAdjust.js';

const events = Object.assign({}, ...Object.values(resonanceEvents));
const chainField={type:'array',minItems:1,maxItems:4,items:{type:'string',enum:Object.keys(events)}};
export const resonanceSchema = {
  type:'object', additionalProperties:false, required:['chain'],
  description:'Consecutive actions. shooter: kill/graze/pulse/supply. platformer: jump/gem/stomp/flag. adventure: dash/crystal/stun. On revisiting a lit stage returnGift replaces gift.',
  properties:{
    chain:chainField,returnChain:{...chainField,description:'Optional alternate sequence on previously lit stages.'},
    actorDelay:{type:'integer',minimum:-1,maximum:30},cameraDelay:{type:'integer',minimum:-1,maximum:30},
    fxDelay:{type:'integer',minimum:0,maximum:30},cueDelay:{type:'integer',minimum:0,maximum:30},
    span:{type:'integer',minimum:1,maximum:8},
    ...Object.fromEntries(Object.entries(resonanceFields).map(([key,choices])=>[key,{type:'string',enum:Object.keys(choices)}])),
  },
};

export const branchSchema = {...resonanceSchema,properties:{
  ...resonanceSchema.properties,
  scope:{type:'string',enum:['1','2','3','4','1.wave','1.boss','2.wave','2.boss','3.wave','3.boss'],
    description:'Optional stage or room number. Shooter also supports wave-only and boss-only, e.g. 2.boss. Omit to edit the campaign default.'},
}};

// Scene edits in a measured plan change only presentation. Rewards and
// timing windows must come from the agent's checked candidates.
export const sceneEffectSchema={
  type:'object',additionalProperties:false,
  properties:Object.fromEntries(['motion','color','cue','actorDelay','cameraDelay','fxDelay','cueDelay']
    .map(key=>[key,resonanceSchema.properties[key]])),
};

const aliases = {
  击破:'kill',击毁:'kill',擦弹:'graze',脉冲:'pulse',补给:'supply',
  起跳:'jump',跳跃:'jump',宝石:'gem',踩怪:'stomp',旗点:'flag',
  冲刺:'dash',水晶:'crystal',击晕:'stun',
};
const names = {
  gift:{passage:/开路|弹幕通道|捷径|\bpassage\b|\bshortcut\b/,guard:/护盾|保护|\b(?:guard|shield)\b/,repair:/修复|回血|恢复生命|\b(?:repair|heal)\b/,
    charge:/潜能|充能|\b(?:charge|recharge)\b/,bonus:/连锁得分|加分|额外得分|\bbonus\b/},
  color:{amber:/橙|琥珀|\bamber\b/,ice:/冰蓝|\bice\b/,rose:/玫红|\brose\b/,jade:/翡翠|翠绿|\bjade\b/},
  motion:{wave:/涟漪|\bwave\b/,star:/星芒|\bstar\b/,orbit:/环绕|\borbit\b/},
  cue:{silent:/静音|无声|\bsilent\b/,onPickup:/拾取音|pickup sound/,onJump:/跳跃音|jump sound/,onButton:/按键音|button sound/},
};
function matchChoice(key,text) {
  return Object.keys(names[key]).find(k=>names[key][k].test(text));
}

// The title, genre, cue and playtest duration are not gameplay events.
export function rulePatch(brief) {
  const text=brief.toLowerCase()
    .replace(/「[^」]*」|《[^》]*》|"[^"]*"|(?:游戏|game)\s*#[\w-]+|(?:名叫|名为|叫)\s*[^\s，。,]+/g,' ')
    .replace(/(?:自动)?试玩\s*\d+\s*秒|play\s?test(?: for)?\s*\d+\s*s(?:econds?)?/g,' ');
  const commands=text.replace(/跳跃音|jump sound|(?:平台|横版)跳跃/g,' ')
    .replace(/([两二三四234])次(击破|击毁|擦弹|冲刺|起跳|跳跃|踩怪|击晕)/g,(_,n,action)=>
      action.repeat(({两:2,二:2,三:3,四:4})[n]||Number(n)));
  const [primary,revisit='']=commands.split(/重访|再来|on return|on revisit/);
  const sequence=part=>Array.from(part.matchAll(/击破|击毁|擦弹|脉冲|补给|起跳|跳跃|宝石|踩怪|旗点|冲刺|水晶|击晕|\b(?:kill|graze|pulse|supply|jump|gem|stomp|flag|dash|crystal|stun)s?\b/g),
    ([key])=>aliases[key] || key.replace(/s$/,''));
  const chain=sequence(primary);
  const returnChain=sequence(revisit);
  const seconds=text.match(/(\d+(?:\.\d+)?)\s*(?:秒|s\b|seconds?\b)/);
  const patch={};
  if(chain.length) patch.chain=chain;
  if(returnChain.length) patch.returnChain=returnChain;
  if(seconds) patch.span=Number(seconds[1]);
  const [first,back]=text.split(/重访|再来|on return|on revisit/);
  for(const key of Object.keys(names)) {
    const choice=matchChoice(key,key==='gift'?first:text);
    if(choice) patch[key]=choice;
  }
  const reward=back && matchChoice('gift',back);
  if(reward) patch.returnGift=reward;
  return patch;
}

export function creationRule(genre,brief='',explicit) {
  if(explicit) return {...resonanceSeed(genre),...explicit};
  if(!Object.hasOwn(resonanceEvents,genre)) return;
  const patch=rulePatch(brief);
  const marked=/共鸣|动作连锁|\bresonance\b/i.test(brief);
  if(!patch.chain || (!marked && (!patch.gift || (patch.chain.length<2 && patch.span===undefined)))) return;
  return {...resonanceSeed(genre),...patch};
}

// Scope is a branch instruction. A stage mentioned in a new-game brief
// must not silently narrow that game's default rule.
export function branchPatch(brief='') {
  const text=brief.toLowerCase().replace(/「[^」]*」|《[^》]*》|"[^"]*"|game\s*#[\w-]+/g,' ');
  const patch=rulePatch(brief);
  const zh=text.match(/第\s*([一二三四两\d]+)\s*(关|间|个?房间|波|星域)/);
  const en=text.match(/\b(stage|room|sector|wave|boss)\s*#?(\d+)\b/);
  if(!zh && !en) return patch;
  const n=zh?.[1] || en[2];
  const stage=({一:1,二:2,两:2,三:3,四:4})[n] || Number(n);
  const phase=/首领|头目|母舰|\bboss\b/.test(text) ? '.boss' : zh?.[2]==='波' || en?.[1]==='wave' ? '.wave' : '';
  return {...patch,scope:String(stage)+phase};
}

export function branchRule(game,patch) {
  // A full replay rule is a snapshot. Do not inherit untested delays or a
  // different return chain when the parent game already has an authored rule.
  if(validResonance(game.genre,patch) && patch.returnChain) return {...patch};
  const current=game.config?.stageRules?.[patch.scope] ?? game.config?.resonance;
  const base=validResonance(game.genre,current) ? current : resonanceSeed(game.genre);
  if(base!==current && !patch.chain) return;
  return Object.fromEntries(Object.keys(branchSchema.properties)
    .filter(k=>patch[k]!==undefined || base[k]!==undefined).map(k=>[k,patch[k]??base[k]]));
}

export function ruleProblem(genre,rule) {
  if(!Object.hasOwn(resonanceEvents,genre)) return '请选择射击、平台跳跃或收集探险作品。';
  if(!validResonance(genre,rule)) return '选择 1 至 4 个同一玩法的动作，限时 1 至 8 秒。可用动作有'+Object.values(resonanceEvents[genre]).join('、')+'。';
}

// A reviewed chain and its starting physics must survive execution unchanged.
export function campaignConfig({genre,description,resonance}) {
  const base=structuredClone(getTemplate(genre).config);
  const config=localAdjust(genre,description,base) || base;
  return {...config,resonance};
}
