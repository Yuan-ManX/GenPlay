import test from 'node:test';
import assert from 'node:assert/strict';
import { studyOpening } from './openingStudy.js';
import { getTemplate } from '../templates/gameTemplates.js';
import { openingProfiles } from '../../shared/opening.js';

test('opening measurements repeat without editing configs or sacrificing successful routes',()=>{
  for (const genre of Object.keys(openingProfiles)) {
    const config=structuredClone(getTemplate(genre).config);
    const run=()=>studyOpening({genre,config,seed:42});
    const study=run();
    assert.deepEqual(study,run());
    assert.deepEqual(config,getTemplate(genre).config);
    assert.notEqual(study.validation.seed,study.base.seed);
    assert.ok(study.validation.lag>study.base.lag);
    assert.equal(study.frames,600);
    assert.ok(study.tested>0 && study.tested<=6);
    if (genre==='platformer') assert.equal(study.reason,'losses');
    if (genre==='shooter') assert.equal(study.reason,'validation');
    if (['snake','breakout','adventure'].includes(genre)) assert.ok(study.choice);
    if (!study.choice) continue;
    for (const [before,after] of [[study.base,study.choice.trial],[study.validation,study.choice.validation]]) {
      assert.equal(after.seed,before.seed);
      assert.equal(after.lag,before.lag);
      assert.ok(after.median<=before.median*.95 && after.losses<3);
      assert.equal(after.runs.length,3);
      before.runs.forEach((run,index)=>{
        const next=after.runs[index];
        if (!run.lost) assert.equal(next.lost,false);
        if (run.first) assert.ok(next.first);
        if (run.won) assert.ok(next.won);
        if (run.chains) assert.ok(next.chains);
      });
    }
  }
});

test('passive points never count as a first interaction',()=>{
  const config=structuredClone(getTemplate('racing').config);
  config.obstacle.spawnEvery=700;
  config.scoring={survive:100};
  const study=studyOpening({genre:'racing',config,seed:0xffffffff});
  assert.ok(study.validation.seed>=0 && study.validation.seed<=0xffffffff);
  assert.equal(study.base.median,null);
  assert.equal(study.base.hits,0);
  assert.equal(study.choice,null);
});

test('stopping a study cancels the simulation worker',async()=>{
  const {simulate}=await import('../tools/playTest.js');
  const controller=new AbortController();
  const run=simulate({compare:true,opening:true,genre:'snake',config:getTemplate('snake').config,seed:42},controller.signal);
  controller.abort();
  await assert.rejects(run,{name:'AbortError'});
});
