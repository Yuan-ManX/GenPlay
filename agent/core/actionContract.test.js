import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../index.js';
import { fieldError } from './actionContract.js';
import { repairArgs } from './argRepair.js';

test('nested chapter validation identifies the invalid field without disclosing its content', () => {
  const schema = createAgent().tools.get('weave_world').parameters;
  const spec = { route:[[10,20],[30,40],[50,'private text']] };
  const args = { voyage:[{parent:0,gate:schema.properties.voyage.items.properties.gate.enum[0],spec}] };
  assert.equal(fieldError(schema,args), '参数.voyage[0].spec.route[2][1] 类型不符');
  spec.route[2][1] = 60;
  assert.equal(fieldError(schema,args), null);
  spec.route.pop();
  assert.match(fieldError(schema,args), /数量不符/);
});

test('numeric seeds accept integer strings but reject fractions, out-of-range values and unknown fields', () => {
  const schema = createAgent().tools.get('compare_feel').parameters;
  const check = args => fieldError(schema,repairArgs('compare_feel',schema,{gameId:'g',...args}).args);
  assert.equal(check({seed:'42'}),null);
  assert.match(check({seed:'42.1'}),/类型不符/);
  assert.match(check({seed:2 ** 32}),/超出范围/);
  assert.match(check({mode:'guess'}),/可选范围/);
  assert.match(check({extra:'private'}),/未定义字段/);
});

test('alternative types distinguish exactly one match from at least one', () => {
  const variants = [{type:'number'},{type:'integer'}];
  assert.equal(fieldError({anyOf:variants},1),null);
  assert.match(fieldError({oneOf:variants},1),/格式不符/);
  assert.equal(fieldError({oneOf:variants},1.5),null);
  assert.match(fieldError({anyOf:variants},null),/格式不符/);
});
