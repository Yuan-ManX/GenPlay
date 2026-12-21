import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent } from '../index.js';
import { getTemplate } from '../templates/gameTemplates.js';
import { GameService } from '../../backend/services/GameService.js';
import { createTrial, demoInput, variants } from '../../web/src/gameplay/trials.js';
import { compareFeelTool } from './compareFeel.js';

function sample(genre) {
  return { id: 'g_sample', genre, config: structuredClone(getTemplate(genre).config) };
}

for (const genre of ['shooter', 'adventure', 'platformer', 'breakout', 'snake', 'racing']) {
  test(genre + ' • synchronized replay agrees with agent and restores the timeline', async () => {
    const game = sample(genre);
    const original = structuredClone(game);
    const trial = createTrial(game);
    while (!trial.ended) trial.record(demoInput(genre, trial.frame));
    const agent = compareFeelTool({ gameService: { getById: async () => game } });
    const report = await agent.execute({ gameId: game.id });
    assert.deepEqual(report.results, trial.results());
    assert.equal(trial.divergence, report.divergence);
    assert.ok(trial.divergence > 0);
    trial.seek(report.divergence - 1);
    assert.equal(trial.divergence, null);
    trial.seek(trial.length);
    assert.deepEqual(trial.results(), report.results);
    trial.seek(5);
    trial.record({ left: true });
    assert.equal(trial.length, 6);
    trial.seek(600);
    assert.equal(trial.frame, 6);
    assert.deepEqual(game, original);
  });
}

test('comparison is read-only and does not also run a tuning playbook', async () => {
  const agent = createAgent({ gameService: { getById: async () => sample('shooter') } });
  agent.provider.apiKey = '';
  const response = await agent.handleMessage({ sessionId: 'trial', selectedGameId: 'g_sample', message: '生成手感对比' });
  assert.deepEqual(response.toolTrace, [{ tool: 'compare_feel', ok: true }]);
  assert.equal(response.editorActions[0].type, 'studio:trial');
  assert.equal(response.toolResults[0].result.divergence, 104);
  assert.throws(() => variants(sample('rpg')), /支持/);
});

test('save only the chosen change and design data in a fresh draft, reject stale revisions', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'genplay-trial-'));
  const service = new GameService(dir);
  t.after(async () => { service.store.db?.close(); await rm(dir, { recursive: true, force: true }); });
  const source = await service.create({ ...sample('shooter'), status: 'published', name: '轨道',
    assets: [{ id: 'a' }], audio: { composed: [{ id: 'song' }] }, scripts: 'demo' });
  const { id, updatedAt } = source;
  const draft = await service.saveVariant(id, { key: 'low', updatedAt, config: { ignored: true } });
  assert.notEqual(draft.id, id);
  assert.equal(draft.status, 'draft');
  assert.equal(draft.shareCode, null);
  assert.equal(draft.meta.trial.sourceId, id);
  assert.equal(draft.config.player.speed, 3.22);
  assert.deepEqual(draft.config, variants(source)[1].config);
  assert.deepEqual(draft.assets, source.assets);
  assert.deepEqual(draft.audio, source.audio);
  assert.equal(draft.scripts, source.scripts);
  assert.deepEqual(await service.getById(id), source);
  await assert.rejects(service.saveVariant(id, { key: 'high', updatedAt: 'stale' }), { status: 409 });
  await assert.rejects(service.saveVariant(id, { key: 'base', updatedAt }), { status: 400 });
  assert.equal((await service.list()).length, 2);
  const evolved = await service.saveVariant(id, { key:'high', amount:20, updatedAt, tape:[4], config:{ player:{ speed:100 } } });
  assert.equal(evolved.config.player.speed,5.52);
  assert.deepEqual(evolved.meta.trial,{ sourceId:id, updatedAt, key:'high', amount:20 });
  assert.equal(evolved.tape,undefined);
  for (const amount of [0, 15, -20, 101, null, '30']) {
    await assert.rejects(service.saveVariant(id,{ key:'low', updatedAt, amount }),{status:400});
  }
  assert.deepEqual(await service.getById(id),source);
  assert.equal((await service.list()).length,3);
});
