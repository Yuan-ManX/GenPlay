import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../index.js';
import { getTemplate } from '../templates/gameTemplates.js';
import { createLane, demoInput, variants, trialSteps } from '../../web/src/gameplay/trials.js';
import { actionsFor, compareRuns, decodeInput, encodeInput, replayTrial, tryMove } from '../../web/src/gameplay/evolution.js';

function fixture(genre = 'shooter') {
  const game = { id:'game_a', genre, config:structuredClone(getTemplate(genre).config), updatedAt:'v1' };
  const agent = createAgent({ gameService:{ getById:async id=>id === game.id ? game : null } });
  agent.provider.apiKey = '';
  const record = (tape, session = 'a', updatedAt = 'v1') => agent.runEditorTool('compare_feel', {
    gameId:game.id, seed:42, recording:{ tape, updatedAt },
  },session);
  const send = (message,sessionId='a') => agent.handleMessage({ sessionId, message, selectedGameId:game.id });
  return { agent, game, record, send };
}

for (const genre of ['shooter','adventure','platformer','racing','snake','breakout']) {
  test(genre + ' • original, agent replay and both chosen branches agree', async () => {
    const { game, record } = fixture(genre);
    const original = structuredClone(game);
    const lane = createLane(genre, variants(game)[0],42);
    const actions = actionsFor(genre);
    const tape = [];
    while (!lane.state.over && !lane.state.won && tape.length < 600) {
      const input = demoInput(genre,tape.length);
      const keys = new Set(Object.keys(input).filter(k => input[k]));
      const mask = encodeInput(actions,keys);
      tape.push(mask);
      lane.step(decodeInput(actions,mask));
    }
    const report = await record(tape);
    assert.equal(report.ok,true,report.error);
    assert.deepEqual(report.results[0],lane.report());
    const trial = replayTrial(game,42,tape,report.steps);
    assert.deepEqual(trial.results(),report.results);
    assert.equal(trial.divergence,report.divergence);
    if (tape.length >= 60) {
      assert.equal(report.echo.tracks.length,report.advice.move ? 2 : 1);
      assert.ok(report.echo.checks.every(check=>check.reached));
    }
    const { move } = report.advice;
    if (move) {
      assert.ok(actions.includes(move.action));
      assert.ok(move.duration > 0 && move.duration <= 12);
      assert.ok(move.frame >= 1 && move.frame + move.duration - 1 <= tape.length);
      const preview = replayTrial(game,42,tryMove(genre,tape,move),report.steps);
      assert.deepEqual(preview.results()[0],move.after);
      assert.ok(compareRuns(move.after,report.results[0]) > 0);
    }
    for (const amount of trialSteps) {
      const trial = replayTrial(game,42,tape,{low:amount,high:amount});
      for (const i of [1,2]) {
        const diff = compareRuns(report.results[i],trial.results()[i]);
        assert.ok(diff >= 0);
        if (!diff) assert.ok(report.steps[report.results[i].key] <= amount);
      }
    }
    assert.deepEqual(game,original);
  });
}

test('the same seed yields different selected steps for different player actions',async()=>{
  const { record } = fixture();
  const straight = await record(Array(240).fill(17));
  assert.deepEqual(straight.steps,{low:10,high:30});
  assert.deepEqual(straight.better,['low','high']);
  const turns = await record(Array.from({length:180},(_,i)=>16+[8,4,1,2][Math.floor(i/24)%4]));
  assert.deepEqual(turns.steps,{low:10,high:10});
  assert.deepEqual(turns.better,[]);
  const tied = await record([1,0,0]);
  assert.equal(tied.divergence,null);
  assert.deepEqual(tied.better,[]);
});

test('GenPlay opens recording, scopes recap to session and revision, and clears it on reset',async()=>{
  const { record, send, agent, game } = fixture();
  const start = await send('录一局');
  assert.equal(start.editorActions[0].payload.record,true);
  const r = await record(Array(240).fill(17));
  assert.equal((await send('回顾实玩')).reply,r.summary);
  assert.equal((await send('回顾实玩','other')).toolTrace[0].ok,false);
  game.updatedAt='v2';
  assert.equal((await send('复盘刚才那局')).toolTrace[0].ok,false);
  assert.equal((await record([1,2,0])).ok,false);
  assert.equal((await record([1,2,0],'a','v2')).ok,true);
  agent.reset('a');
  assert.equal((await send('回顾实玩')).toolTrace[0].ok,false);
});

test('invalid, idle, overlong, and post-death action tapes are rejected',async()=>{
  const { record } = fixture('snake');
  for (const tape of [[],null,'left',[0,0],[-1],[16],[1.2],['2'],[true],Array(601).fill(1),Array(600).fill(8)]) {
    assert.equal((await record(tape)).ok,false);
  }
});

test('three rounds choose one pair of settings and rescore every earlier round', async () => {
  const {agent, game, record, send} = fixture();
  const tape = Array(180).fill(17);
  const first = await record(tape);
  assert.deepEqual(first.steps,{low:10,high:30});
  const previous = [42,43].map(seed=>({seed,tape}));
  const report = await agent.runEditorTool('compare_feel',{
    gameId:game.id,seed:44,recording:{updatedAt:game.updatedAt,tape,previous},
  },'a');
  assert.deepEqual(report.steps,{low:30,high:30});
  assert.deepEqual(report.stability.low,{amount:30,improved:3,worse:0,same:0,leads:3});
  assert.equal(report.stability.high.same,1);
  assert.equal(report.advice.pick,'low');
  assert.match((await send('哪一版更稳')).reply,/改善 3 局，持平 0 局，没有退步/);
  assert.deepEqual(report.rounds.map(r=>r.seed),[42,43,44]);
  for (const round of report.rounds) {
    const replay = replayTrial(game,round.seed,tape,report.steps);
    assert.deepEqual(replay.results(),round.results);
    assert.equal(replay.divergence,round.divergence);
  }
  assert.ok(!JSON.stringify(report).includes(JSON.stringify(tape)));
  const recap = await send('回顾三局');
  assert.equal(recap.reply,report.summary);
  assert.match(recap.reply,/改善 3 局/);
  assert.equal((await send('三局定手感')).editorActions[0].payload.record,true);
});

test('recorded batches reject repeated seeds, bad actions and excess rounds', async () => {
  const {agent,game} = fixture();
  const sample = {seed:5,tape:[16,1,2]};
  for (const previous of [[sample,sample],[{...sample,seed:42}],[{...sample,seed:-1}],
    [{...sample,tape:[32]}],[null],[sample,{...sample,seed:6},{...sample,seed:7}],{}]) {
    const result = await agent.runEditorTool('compare_feel',{
      gameId:game.id,seed:42,recording:{updatedAt:game.updatedAt,tape:[1],previous},
    },'a');
    assert.equal(result.ok,false);
  }
});

test('one changed move reproduces its predicted outcome without altering the creator tape',async t=>{
  const { agent, game, record, send } = fixture();
  const tape = Array(240).fill(16);
  const report = await record(tape);
  const { move, pick } = report.advice;
  assert.equal(pick,null);
  assert.ok(move);
  const changed = tryMove(game.genre,tape,move);
  assert.deepEqual(tape,Array(240).fill(16));
  assert.ok(changed.some((mask,i)=>mask!==tape[i]));
  assert.ok(changed.every((mask,i)=>mask===tape[i] || (i>=move.frame-1 && i<move.frame-1+move.duration)));
  const [after] = replayTrial(game,42,changed,report.steps).results();
  assert.deepEqual(after,move.after);
  assert.ok(compareRuns(after,report.results[0])>0);
  agent.provider.apiKey = 'test';
  const network = t.mock.method(globalThis,'fetch',async()=>{throw new Error('unexpected online call');});
  const guidance = await send('下一局怎么试？');
  assert.equal(network.mock.callCount(),0);
  assert.match(guidance.reply,/一招之差/);
  assert.ok(guidance.reply.includes(move.text));
  assert.equal(guidance.runtime,'genplay-local');
  assert.deepEqual(guidance.editorActions,[]);
  assert.equal((await send('下一局怎么试','other')).toolTrace[0].ok,false);
  game.updatedAt = 'v2';
  assert.equal((await send('哪一版更稳')).toolTrace[0].ok,false);
});

test('a short tied sample returns an experiment, with no invented move or winner',async()=>{
  const {record} = fixture();
  const result = await record([1]);
  assert.equal(result.advice.move,null);
  assert.equal(result.advice.pick,null);
  assert.match(result.advice.next,/下一局/);
});
