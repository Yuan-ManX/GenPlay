import test from 'node:test';
import assert from 'node:assert/strict';
import { languages, translator, validLocale } from './locale.js';
import { messages } from './messages.js';

test('new and unsupported preferences use English', () => {
  for (const code of [null, undefined, '', 'unknown']) {
    assert.equal(validLocale(code), 'en');
    assert.equal(translator(code)('创作工坊'), 'Studio');
  }
});

test('the five locales preserve names and icons in localized controls', () => {
  const labels = { en: 'Play', 'zh-CN': '试玩', ja: 'をプレイ', ko: '플레이', es: 'Jugar a' };
  assert.deepEqual(Object.keys(languages), Object.keys(labels));
  for (const [code, label] of Object.entries(labels)) {
    const tr = translator(code);
    const name = 'Moon 星 {name}';
    const result = tr('🎮 试玩 {name}', { name });
    assert.ok(result.startsWith('🎮 ') && result.includes(name) && result.includes(label), result);
    assert.equal(tr('Untitled demo'), 'Untitled demo');
  }
});

test('every translation has the same placeholders as its source', () => {
  const placeholders = text => (text.match(/\{\w+\}/g) || []).sort();
  for (const [source, row] of Object.entries(messages)) {
    assert.equal(row.length, Object.keys(languages).length - 1, source);
    for (const value of row) {
      assert.ok(value.trim(), source);
      assert.deepEqual(placeholders(value), placeholders(source), source);
    }
  }
});
