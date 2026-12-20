// GenPlay's tool vocabulary is a small, explicit subset of JSON Schema.
// Report the first invalid field without echoing creator content or asset data.
const types = {
  object: value => value !== null && typeof value === 'object' && !Array.isArray(value),
  array: Array.isArray,
  number: Number.isFinite,
  integer: Number.isSafeInteger,
  boolean: value => typeof value === 'boolean',
  string: value => typeof value === 'string',
  null: value => value === null,
};

export function fieldError(rule, value, path = '参数') {
  if (!rule || typeof rule !== 'object') return path + '缺少定义';
  if (rule.type && !types[rule.type]?.(value)) return path + ' 类型不符';
  if (rule.enum && !rule.enum.includes(value)) return path + ' 不在可选范围内';
  if (rule.anyOf && !rule.anyOf.some(r => !fieldError(r,value))) return path + ' 格式不符';
  if (rule.oneOf && rule.oneOf.filter(r => !fieldError(r,value)).length !== 1) return path + ' 格式不符';
  if (typeof value === 'number' && (value < rule.minimum || value > rule.maximum)) return path + ' 超出范围';
  if (typeof value === 'string' && rule.maxLength !== undefined && [...value].length > rule.maxLength) return path + ' 过长';
  if (Array.isArray(value)) {
    if (value.length < rule.minItems || value.length > rule.maxItems) return path + ' 数量不符';
    if (rule.items) {
      for (let i = 0; i < value.length; i++) {
        const error = fieldError(rule.items, value[i], path + '[' + i + ']');
        if (error) return error;
      }
    }
  } else if (types.object(value)) {
    for (const key of rule.required || []) {
      if (!Object.hasOwn(value,key)) return path + ' 缺少 ' + key;
    }
    const fields = rule.properties || {};
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(fields,key)) {
        if (rule.additionalProperties === false) return path + ' 含未定义字段';
        continue;
      }
      const error = fieldError(fields[key], value[key], path + '.' + key);
      if (error) return error;
    }
  }
  return null;
}
