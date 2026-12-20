import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent, MemoryStore } from '../index.js';
import { modelSettings } from '../providers/modelSettings.js';
import { runtime, runtimeLabel, toolLabel } from '../../shared/genplay.js';

test('all registered studio tools have readable labels', () => {
  for (const name of createAgent().tools.listNames()) {
    assert.notEqual(toolLabel(name),'创作操作',name);
    assert.match(toolLabel(name),/[\u4e00-\u9fff]/);
  }
  assert.equal(runtimeLabel(runtime.online),'GenPlay · 在线创作');
  assert.equal(runtimeLabel(runtime.local),'GenPlay · 本地创作');
});

test('restoring session metadata preserves original messages and normalizes old labels',async t=>{
  const dir = await mkdtemp(join(tmpdir(),'gp-memory-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const persistPath = join(dir,'session.json');
  const messages = ['old-local','unknown',runtime.online].map(value=>({
    role:'assistant',content:'原文',meta:{runtime:value},
  }));
  await writeFile(persistPath,JSON.stringify({sessions:[{sessionId:'s',messages}]}));
  const memory = new MemoryStore(40,30,{persistPath});
  assert.deepEqual(memory.get('s').map(m=>m.meta.runtime),[runtime.local,'genplay',runtime.online]);
  assert.ok(memory.get('s').every(m=>m.content==='原文'));
});

test('server and agent configuration keep model credentials with their endpoint',()=>{
  const old = { OPENAI_API_KEY:'old', OPENAI_BASE_URL:'https://old.invalid/', OPENAI_MODEL:'old-model' };
  const config = { ...old, GENPLAY_MODEL_URL:'https://new.invalid/v1/', GENPLAY_MODEL:'new-model' };
  assert.equal(modelSettings(old).apiKey,'old');
  assert.equal(modelSettings(config).apiKey,'');
  assert.deepEqual(modelSettings({...config, GENPLAY_MODEL_KEY:'new'}),
    {baseURL:'https://new.invalid/v1',apiKey:'new',model:'new-model'});
});
