// The workbench and the planner use the same editable subset of the studio tools.
import { listGenres } from '../agent/templates/gameTemplates.js';
import { weaveTriggers, weaveEffects, weaveMotion, weaveSkies, weaveVoices, weaveGoals } from '../web/src/gameplay/weave.js';

const choice = values => ({type:'string',enum:values});
const integer = (minimum,maximum) => ({type:'integer',minimum,maximum});
const record = (properties, required=[]) => ({type:'object',properties,required,additionalProperties:false});
const seed = integer(0,0xffffffff);
const name = {type:'string',maxLength:60};
const speed = {type:'number',minimum:0.01,maximum:100};
const rule = record({
  when:choice(Object.keys(weaveTriggers)), every:integer(1,8),
  then:choice(Object.keys(weaveEffects)), voice:choice(Object.keys(weaveVoices)),
  motion:choice(Object.keys(weaveMotion)),
},['when','then']);

export const designActions = {
  create_game:record({name, genre:choice(listGenres().map(g=>g.key)),
    description:{type:'string',maxLength:500}},['genre','description']),
  weave_world:record({name, brief:{type:'string',maxLength:500}, goal:choice(Object.keys(weaveGoals)), tempo:integer(60,160),
    sky:choice(Object.keys(weaveSkies)), voice:choice(Object.keys(weaveVoices)),
    motion:choice(Object.keys(weaveMotion)), branching:{type:'boolean'},
    rules:{type:'array',minItems:1,maxItems:5,items:rule}},['goal','tempo','rules']),
  apply_style_theme:record({theme:choice(['retro_pixel','cyberpunk','sakura','arcade','sunset','ocean','forest'])},['theme']),
  tweak_params:record({speed,hp:integer(1,10000),enemySpeed:speed,enemyHp:integer(1,10000),
    difficulty:choice(['easy','normal','hard','hell'])}),
  compose_music:record({mood:choice(['calm','intense','boss','menu','victory']),bars:integer(1,16),seed},['mood']),
  play_test:record({duration:integer(1,30),seed}),
};

export const designSchema = record(designActions);
