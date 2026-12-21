/**
 * GameService - Game business service layer.
 * Adds publish/community listing, asset library operations,
 * and multiplayer toggle endpoints to the CRUD + run.
 */
import { variants, supportsTrial, trialSteps } from '../../web/src/gameplay/trials.js';
import { runSavedGame } from '../../agent/tools/runGame.js';
import { GameStore } from '../models/GameStore.js';
import { SharedAssetLibrary } from '../../agent/templates/assetLibrary.js';

export class GameService {
  constructor(dataDir) {
    this.store = new GameStore(dataDir);
    this.assetLibrary = new SharedAssetLibrary();
  }

  create(data) { return this.store.create(data); }
  getById(id) { return this.store.getById(id); }
  list(filters = {}) { return this.store.list(filters); }
  stats() { return this.store.stats(); }
  update(id, patch, expectedVersion) { return this.store.update(id, patch, expectedVersion); }
  remove(id) { return this.store.remove(id); }

  async saveVariant(id, { key, updatedAt, amount = 30 } = {}) {
    const source = await this.getById(id);
    if (!source) throw Object.assign(new Error('原作不存在'), { status: 404 });
    if (!updatedAt || source.updatedAt !== updatedAt) {
      throw Object.assign(new Error('原作已更新，请重新打开一局三变'), { status: 409 });
    }
    if (!supportsTrial(source.genre) || !['low', 'high'].includes(key) || !trialSteps.includes(amount)) {
      throw Object.assign(new Error('此方案无法保存'), { status: 400 });
    }
    // Recompute the single change on the server. Never accept a client-supplied patch.
    const choice = variants(source, { low:amount, high:amount }).find(v => v.key === key);
    return this.store.create({
      ...structuredClone(source), status: 'draft', name: source.name + ' · ' + choice.title,
      meta: { ...structuredClone(source.meta), trial: { sourceId: id, updatedAt, key, amount } },
      config: structuredClone(choice.config),
    });
  }

  async run(id) {
    const {ok,error,result,conflict} = await runSavedGame(this,id);
    if (conflict) throw Object.assign(new Error(error), {status:409});
    return {ok,error,result};
  }

  // ---- Publish / Community ----
  publish(id, options = {}) { return this.store.publishGame(id, options); }
  listPublished(filters = {}) { return this.store.listPublished(filters); }
  getPublished(code) { return this.store.getPublished(code); }
  bumpPlay(code) { return this.store.bumpPublishedPlay(code); }
  likePublished(code) { return this.store.likePublished(code); }
  addComment(code, comment) { return this.store.addPublishedComment(code, comment); }
  listComments(code, options) { return this.store.listPublishedComments(code, options); }

  // ---- Asset store integration ----
  searchAssetsLibrary(query = {}) { return { ok: true, results: this.assetLibrary.search(query), totalTags: this.assetLibrary.allTags().length }; }
  listThemes() { return this.assetLibrary.listThemes(); }
  listScenarios() { return this.assetLibrary.listScenarios(); }
  listSnippets() { return this.assetLibrary.listSnippets(); }
  listNodePresets() { return this.assetLibrary.listNodePresets(); }
  installSnippet(gameId, snippetKey) {
    return (async () => {
      const game = await this.getById(gameId);
      if (!game) return { ok: false, error: 'Game not found' };
      const patch = this.assetLibrary.installSnippet(game, snippetKey);
      if (!patch) return { ok: false, error: 'Snippet not found' };
      const updated = await this.update(gameId, patch);
      return { ok: true, applied: true, game: updated };
    })();
  }

  addAsset(asset) { return this.store.addAsset(asset); }
  listAssets(filters) { return this.store.listAssets(filters); }
  installAsset(id) { return this.store.bumpAssetInstall(id); }

  // ---- Multiplayer toggles ----
  async setMultiplayer(id, config) {
    const game = await this.getById(id);
    if (!game) return { ok: false, error: 'Game not found' };
    const prev = game.config?.meta?.multiplayer || { mode: 'off', maxPlayers: 1 };
    const next = { ...prev, ...config };
    const meta = { ...(game.config?.meta || {}), multiplayer: next };
    const updated = await this.update(id, { config: { ...(game.config || {}), meta } });
    return { ok: true, multiplayer: next, game: updated };
  }
}
