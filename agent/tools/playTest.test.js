import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listGenres } from '../../web/src/gameplay/registry.js';
import { getTemplate } from '../templates/gameTemplates.js';
import { playTestTool } from './playTest.js';

async function simulate(genre, duration = 2) {
  const gameService = { getById: async () => ({ genre, config: getTemplate(genre).config }) };
  return playTestTool({ gameService }).execute({ gameId: 'game', duration, seed: 0 });
}
for (const { key } of listGenres()) {
  test('engine smoke test: ' + key, async () => {
    const report = await simulate(key);
    assert.ok(report.ok, report.summary);
    assert.ok(report.frames > 0 && report.frames <= 120);
    assert.ok(Number.isFinite(report.score));
    assert.equal(report.editorActions[0].payload.genre, key);
  });
}
test('fixed seed yields reproducible reports, excessive duration is refused', async () => {
  assert.deepEqual(await simulate('shooter'), await simulate('shooter'));
  assert.equal((await simulate('snake', 100000)).ok, false);
});

test('game randomness does not change the pointer input sequence', async () => {
  const pointers = async genre => (await simulate(genre)).events.filter(e => e.type === 'pointer');
  const targets = await pointers('puzzle');
  assert.deepEqual(targets.map(e => e.frame), [45, 90]);
  assert.deepEqual(await pointers('sandbox'), targets);
});

test('balance compares the same seed before saving and skips unrelated genres', async () => {
  const { balanceGameTool } = await import('./balanceGame.js');
  const game = { id: 'g', genre: 'shooter', config: { enemy: { speed: 6, spawnEvery: 12 } } };
  let writes = 0;
  const tool = balanceGameTool({ gameService: {
    getById: async () => game,
    update: async (id, patch) => { writes++; return { ...game, ...patch }; },
  } });
  const report = await tool.execute({ gameId: 'g', seed: 42 });
  assert.equal(report.baseline.seed, report.playtest.seed);
  assert.ok(report.playtest.frames > report.baseline.frames);
  assert.equal(writes, 1);
  game.genre = 'visual_novel';
  assert.equal((await tool.execute({ gameId: 'g' })).readOnly, true);
  assert.equal(writes, 1);
});
