import test from 'node:test';
import assert from 'node:assert/strict';
import { boardConfig, boardProblem, makeBoard } from './board.js';
import { boardPilot, proveBoard } from './boardPilot.js';
import { getTemplate } from '../../../agent/templates/gameTemplates.js';
import { buildPlayableHtml } from '../../../agent/export/playableBuilder.js';
import { createLane } from './trials.js';
import { studyBoard } from '../../../agent/core/boardStudy.js';

for (const genre of ['snake','breakout']) {
  test(genre+' routes repeat from ordinary controls and finish in the same frame',async()=>{
    for(const seed of [0,42,4399,1379,1024]) {
      const layout=makeBoard(genre,seed);
      assert.equal(boardProblem(layout),null);
      assert.deepEqual(layout,makeBoard(genre,seed));
      const config=boardConfig(getTemplate(genre).config,layout);
      const proof=proveBoard(genre,config);
      assert.equal(proof.runs.length,2);
      for(const run of proof.runs) {
        const pilot=boardPilot(genre,config,run);
        while(pilot.advance()) { /* play to the end */ }
        assert.equal(pilot.state.won,true);
        assert.equal(pilot.state.collected,config.winCondition.count);
        assert.equal(pilot.state.frame,run.frames);
        assert.equal(pilot.state.score,run.score);
      }
      if(seed===4399) {
        const {html}=await buildPlayableHtml({id:'demo',genre,config});
        assert.match(html,/function boardProblem/);
        for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(()=>new Function(match[1]));
      }
    }
  });
}

test('repairing a missed side gate keeps the original tiles and the vertical route',()=>{
  const board={...makeBoard('snake'),gateY:7};
  const config=boardConfig(getTemplate('snake').config,board);
  const prior=structuredClone(config);
  const repairs=studyBoard({genre:'snake',config,recordings:[
    {seed:42,tape:Array(90).fill(8)},{seed:19,tape:Array(32).fill(2)},
  ]});
  assert.equal(repairs.trials[0].before.status,'结束');
  assert.equal(repairs.trials[0].after.status,'进行中');
  assert.equal(repairs.trials[0].after.warps,1);
  assert.deepEqual(repairs.trials[1].after,repairs.trials[1].before);
  assert.deepEqual(repairs.board,{...board,gateY:8});
  assert.deepEqual(config,prior);
});

test('a replay can position the single rescue pad where a ball fell, without gifting a win',()=>{
  const config=getTemplate('breakout').config;
  const result=studyBoard({genre:'breakout',config,recordings:[{seed:1379,tape:[4,...Array(110).fill(1)]}]});
  const [{before,after}]=result.trials;
  assert.equal(before.status,'结束');
  assert.equal(result.board.catchCol,before.miss);
  assert.equal(after.saved,true);
  assert.equal(after.status,'进行中');
  assert.ok(after.score>=before.score);
  assert.equal(studyBoard({genre:'breakout',config,recordings:[{seed:1379,tape:[4,1]}]}),null);
});

test('relay impacts damage each armored tile once and leave a second strike for the armor',()=>{
  const board={...makeBoard('breakout'),radius:1,
    rows:['*........*','..........','..........','..X.......','..++*.....']};
  const lane=createLane('breakout',{config:boardConfig({},board)},42);
  for(let i=0;i<50;i++) lane.step({launch:true});
  assert.equal(lane.state.collected,1);
  assert.equal(lane.state.cleared,3);
  assert.equal(lane.state.bricks.find(b=>b.tile==='X').hp,1);
  assert.equal(lane.state.won,false);
});

test('a trapped start cannot receive a winning route',()=>{
  const board=makeBoard('snake');
  for(const y of [7,8,9]) {
    const row=[...board.rows[y]];
    row[y===8?13:12]='#';
    board.rows[y]=row.join('');
  }
  assert.equal(boardProblem(board),null);
  assert.equal(proveBoard('snake',boardConfig({},board)),null);
});
