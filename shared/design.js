import { landingFields } from './landing.js';
import { trackSchema } from './sprintDesign.js';
import { roomsSchema, roomRequest, viewSchema } from './phaseRooms.js';
import { companionSchema, motionRequest } from './companion.js';
import { extraTuning } from './opening.js';
import { resonanceSchema, branchSchema } from './campaignDesign.js';
// The workbench and the planner use the same editable subset of the studio tools.
import { melodyField } from './weaveScore.js';
import { listGenres } from '../agent/templates/gameTemplates.js';
import { weaveMarks, weaveTriggers, weaveEffects, weaveMotion, weaveSkies, weaveVoices, weaveGoals } from '../web/src/gameplay/weave.js';

const choice = values => ({type:'string',enum:values});
const integer = (minimum,maximum) => ({type:'integer',minimum,maximum});
const record = (properties, required=[]) => ({type:'object',properties,required,additionalProperties:false});
const seed = integer(0,0xffffffff);
const name = {type:'string',maxLength:60};
const speed = {type:'number',minimum:0.01,maximum:100};
export const weaveRuleSchema = record({
  when:choice(Object.keys(weaveTriggers)), every:integer(1,8),
  after:{...choice(Object.keys(weaveTriggers)),description:'Require this prior event within two beats.'},
  remember:{...choice(Object.keys(weaveMarks)),description:'Earn this permanent mark on completing the run.'},
  requires:{...choice(Object.keys(weaveMarks)),description:'Require a mark from a previously completed run.'},
  sky:{...choice(Object.keys(weaveSkies)),description:'Change the sky when triggered.'},
  then:choice(Object.keys(weaveEffects)), voice:choice(Object.keys(weaveVoices)),
  motion:choice(Object.keys(weaveMotion)),
},['when','then']);

export const boardSchema=record({
  kind:choice(['snake','breakout']),skin:choice(['jade','ember','dusk']),
  gateX:integer(0,23),gateY:integer(0,15),radius:integer(1,3),catchCol:integer(0,9),
  rows:{type:'array',minItems:5,maxItems:16,items:{type:'string',minLength:10,maxLength:24},
    description:'Snake 16x24: . open, # stone, * lotus (4-12). Gate pair per axis at gateX and gateY. Breakout 5x10: . empty, # brick, * core (3-8), + relay, X armor. Set radius and catchCol. Coordinates start at zero.'},
},['kind','skin','rows']);

export const designActions = {
  design_board:record({board:boardSchema},['board']),
  design_sprint:record({track:trackSchema},['track']),
  create_game:record({name, genre:choice(listGenres().map(g=>g.key)),
    description:{type:'string',maxLength:500},resonance:resonanceSchema},['genre','description']),
  forge_resonance:record(branchSchema.properties),
  weave_world:record({name, melody:melodyField, brief:{type:'string',maxLength:500}, goal:choice(Object.keys(weaveGoals)), tempo:integer(60,160),
    sky:choice(Object.keys(weaveSkies)), voice:choice(Object.keys(weaveVoices)),
    motion:choice(Object.keys(weaveMotion)), branching:{type:'boolean'},
    rules:{type:'array',minItems:1,maxItems:5,items:weaveRuleSchema}},['goal','tempo','rules']),
  apply_style_theme:record({theme:choice(['retro_pixel','cyberpunk','sakura','arcade','sunset','ocean','forest'])},['theme']),
  tweak_params:record({...extraTuning,speed,hp:integer(1,10000),enemySpeed:speed,enemyHp:integer(1,10000),
    difficulty:choice(['easy','normal','hard','hell'])}),
  design_rooms:record({rooms:roomsSchema,view:viewSchema},['rooms']),
  animate_companion:record({spec:companionSchema},['spec']),
  compose_music:record({mood:choice(['calm','intense','boss','menu','victory']),bars:integer(1,16),seed},['mood']),
  play_test:record({duration:integer(1,30),seed}),
};

const landingRequired=['platform','extend','checkpoint'];
export const campaignAction=record({
  repairs:{type:'array',minItems:1,maxItems:3,items:record(landingFields,landingRequired)},
  rules:{type:'array',minItems:1,maxItems:6,items:{...branchSchema,required:['scope','chain','returnChain']}},
},['rules']);

// Landing edits can only come from a replay study, never a freeform brief.
export const landingAction=record({...landingFields,
  more:{type:'array',minItems:1,maxItems:2,items:record(landingFields,landingRequired)},
  rule:branchSchema,
},landingRequired);
export const designSchema = record(designActions);
export const briefSchema = record({...designActions,animate_companion:motionRequest,design_rooms:roomRequest});

// Only a complete, unstarted design can be reproduced in a private playfield.
const previewActions=new Set(['direct_campaign','design_landing','design_board','design_sprint','create_game','weave_world','forge_resonance','apply_style_theme','tweak_params','design_rooms','animate_companion','play_test']);
export function canRehearse(plan) {
  return plan?.status==='ready' && plan.steps.length>1 &&
    plan.steps.at(-1).action?.name==='play_test' &&
    plan.steps.every(s=>s.status==='pending' && previewActions.has(s.action?.name));
}
