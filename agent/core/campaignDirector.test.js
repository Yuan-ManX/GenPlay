import test from 'node:test';
import assert from 'node:assert/strict';
import { directCampaign } from './campaignDirector.js';
import { scoutRoute } from '../../shared/campaignRoutes.js';
import { visit } from '../../shared/branchReplay.js';
import { landingPilot } from '../../web/src/gameplay/landingPilot.js';
import { withCampaignRule } from '../../web/src/gameplay/resonance.js';
import { getTemplate } from '../templates/gameTemplates.js';

for(const [genre,count] of Object.entries({platformer:3,shooter:6,adventure:4})) {
  test(genre+' director reproduces first and return triggers with the original controls',()=>{
    const config=structuredClone(getTemplate(genre).config);
    const {scenes,routes}=directCampaign({genre,config});
    assert.equal(scenes.length,count);
    assert.ok(!config.stageRules);
    const defaults=scenes.map(s=>s.choices[s.selected].rule).reduce(withCampaignRule,config);
    for(const scene of scenes) for(const {rule,runs,matched,highlight} of scene.choices) {
      assert.equal(runs.length,3);
      assert.ok(matched>0 && runs[highlight].returnFirst!=null);
      const combined=withCampaignRule(defaults,rule);
      for(const run of runs) {
        const round=scoutRoute(genre,config,scene.scope,run.seed,run.pilot);
        assert.deepEqual(round.practice,run.practice);
        const first=visit(genre,combined,round,undefined,scene.scope);
        assert.equal(first.first,run.first);
        assert.deepEqual(first.lit,run.lit);
        if(run.first!=null) {
          const back=visit(genre,combined,round,first,scene.scope);
          assert.equal(back.first,run.returnFirst);
        }
      }
    }
    if(genre!=='platformer') return;
    assert.equal(Object.keys(routes).length,scenes.reduce((n,s)=>n*s.choices.length,1));
    for(const [selection,run] of Object.entries(routes)) {
      const mix=scenes.map((s,i)=>s.choices[+selection[i]].rule).reduce(withCampaignRule,config);
      const pilot=landingPilot(mix,run);
      while(pilot.advance()) { /* deterministic proof */ }
      assert.equal(pilot.state.frame,run.frames);
      assert.equal(pilot.state.falls ?? 0,0);
      assert.equal(pilot.state.won,true);
    }
  });
}

test('recorded mode requires distinct scenes and does not replace missing player input with agents',()=>{
  const genre='adventure',config=getTemplate(genre).config;
  const recordings=[{seed:1,tape:[24]},{seed:2,tape:[24]}];
  assert.equal(directCampaign({genre,config,recordings}),undefined);
  recordings[1].practice={stage:2};
  recordings[1].tape=[8];
  assert.equal(directCampaign({genre,config,recordings}),undefined);
});
