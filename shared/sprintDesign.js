import { sprintLength, sprintSkies } from '../web/src/gameplay/sprint.js';

export const trackSchema={
  type:'object',additionalProperties:false,required:['sky','beat','rows'],
  properties:{
    sky:{type:'string',enum:Object.keys(sprintSkies)},
    beat:{type:'integer',minimum:32,maximum:64},
    rows:{type:'array',minItems:sprintLength,maxItems:sprintLength,
      items:{type:'string',minLength:3,maxLength:3},
      description:'18 rows, nearest first. Three lanes per row. One * energy crystal and at least one # traffic car, . is open.'},
  },
};
