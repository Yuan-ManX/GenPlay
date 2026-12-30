import test from 'node:test';
import assert from 'node:assert/strict';
import { selectLayouts } from './layoutSelection.js';
import { layoutChoices, paceSummary } from '../../shared/layoutPace.js';

function option(frames,...statuses) {
  return {frames,trials:statuses.map(status=>({after:{status}}))};
}
const proof=({frames})=>frames ? {runs:[{frames:frames-10},{frames:frames+10}]} : null;

test('the first verified layout stays recommended and only distinct durations appear',()=>{
  const study=selectLayouts([0,300,271,329].map(f=>option(f)),proof);
  assert.deepEqual(layoutChoices(study).map(x=>x.pace),['recommended']);
  const spread=selectLayouts([300,270,330].map(f=>option(f)),proof);
  assert.deepEqual(paceSummary(spread).map(x=>[x.pace,x.meanFrames]),[
    ['recommended',300],['shorter',270],['longer',330],
  ]);
  assert.equal(selectLayouts([option(0)],proof),null);
});

test('a wider timing range cannot trade away a saved run or a win',()=>{
  const keep=frames=>option(frames,'进行中','通关');
  const study=selectLayouts([
    keep(300),option(100,'结束','通关'),option(600,'通关','进行中'),
    keep(240),keep(210),keep(390),keep(360),
  ],proof);
  assert.deepEqual(layoutChoices(study).map(v=>v.meanFrames),[300,210,390]);
});

test('old studies keep the single playable layout without inventing new durations',()=>{
  const saved={board:{rows:['*']},rescued:1};
  assert.deepEqual(layoutChoices(saved),[{...saved,pace:'recommended'}]);
  assert.deepEqual(layoutChoices(null),[]);
});
