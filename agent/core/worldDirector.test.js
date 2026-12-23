import test from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { createAgent } from '../index.js';
import { buildPlayableHtml } from '../export/playableBuilder.js';
import { directChapters, rehearseWorld, rehearsalFrames } from './worldDirector.js';
import { melodyRoute, missingMarks } from '../../shared/weaveScore.js';
import engine, { weaveChapters, weaveNote, weaveMemory } from '../../web/src/gameplay/weave.js';

const canvas = {width:640,height:400};
const weave = {route:melodyRoute('C4 E4 G4 C5'),tempo:100,rules:[
  {when:'dash',then:'score',remember:'ember'},
  {when:'light',after:'dash',then:'clear',requires:'ember',sky:'dusk',voice:'bell',motion:'burst'},
]};
const brief = '创建织境《回响》，旋律 C4 E4 G4 C5，冲刺加分并留下余烬，持有余烬时冲刺后两拍内点亮星点清空暗星并奏响风铃星芒切换晚霞';

test('a melody maps back to the requested notes including both endpoints',()=>{
  const notes = 'C4 D4 E4 G4 A4 C5 D5 E5';
  assert.equal(melodyRoute(notes).map(([,y])=>weaveNote(y)).join(' '),notes);
  assert.equal(melodyRoute('C4 E4'),null);
  assert.equal(melodyRoute('C4 F5 G4'),null);
  assert.equal(melodyRoute('c4-g4-c5').length,3);
});

test('completed runs unlock marks after reopening, isolated by game and absent from previews',t=>{
  const old = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const store = new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k),
  }});
  t.after(()=>old ? Object.defineProperty(globalThis,'localStorage',old) : delete globalThis.localStorage);
  const start=id=>engine.init(canvas,{weave},id);
  const first=start('port');
  engine.update(first,{shoot:true});
  assert.deepEqual(first.pendingMarks,['ember']);
  assert.equal(start('port').memory.marks,undefined);
  for(let i=0;i<600 && !first.over;i++) {
    const star=first.lights.find(l=>!l.lit);
    engine.onPointer(first,star.x,star.y);
    engine.update(first,{});
  }
  assert.equal(first.sky,'tide');
  assert.deepEqual(weaveMemory('port').marks,['ember']);
  assert.equal(start('island').memory.marks,undefined);
  assert.equal(start().memory.marks,undefined);
  const second=start('port');
  const light=second.lights[0];
  engine.onPointer(second,light.x,light.y);
  engine.update(second,{shoot:true});
  while(!light.lit && second.frame<60) engine.update(second,{});
  assert.equal(second.sky,'dusk');
  assert.equal(second.rings.at(-1).motion,'burst');
  assert.equal(second.sounds.at(-1).voice,'bell');
  const expired=start('port');
  engine.update(expired,{shoot:true});
  while(expired.frame<73) engine.update(expired,{});
  Object.assign(expired.player,{x:light.x,y:light.y});
  engine.update(expired,{});
  assert.equal(expired.count,1);
  assert.equal(expired.sky,'tide');
  rehearseWorld({weave});
  assert.equal(weaveMemory('port').runs,1);
  assert.equal(store.size,1);
});

test('the Agent and live rehearsal agree on both visits and follow actual chapter exits',()=>{
  const config={weave,voyage:[{parent:0,gate:'win',spec:weave}]};
  const report=rehearseWorld(config);
  assert.deepEqual(report.map(r=>r.chapter),[0,1]);
  assert.deepEqual(report.map(r=>r.unlocked),[[],['ember']]);
  assert.deepEqual(report.map(r=>r.sky),['tide','dusk']);
  const preview=rehearsalFrames(config);
  let frame;
  while(!(frame=preview.next()).done) engine.audio(frame.value,{playNote(){}});
  assert.deepEqual(frame.value,report);
});

test('the director compares three families, measures replay outcomes and leaves the map intact',()=>{
  const chapters=weaveChapters({weave});
  const before=structuredClone(chapters);
  const run={path:'',round:5,dashes:4,lights:4,frames:202,hits:0,won:true};
  const {options,interval,sample}=directChapters(chapters,run,[{...run,round:1},{...run,round:2,path:'loss'}]);
  assert.equal(sample,2);
  assert.equal(new Set(options.map(c=>c.key)).size,3);
  for (const choice of options) {
    assert.deepEqual(choice.rounds,rehearseWorld({weave:choice.chapter.spec},interval));
    assert.equal(choice.chapter.gate,'win');
    assert.equal(choice.chapter.parent,0);
  }
  assert.ok(options[0].unlocked);
  assert.equal(options[0].wins,2);
  assert.deepEqual(chapters,before);
  const loss=directChapters(chapters,{...run,hits:3,won:false});
  assert.equal(loss.options[0].chapter.gate,'loss');
  assert.notDeepEqual(loss.options[0].chapter.spec.route,options[0].chapter.spec.route);
});

test('the planner, worker and single-file export carry the same score and rule dependencies',async()=>{
  let game;
  const agent=createAgent({provider:{apiKey:''},gameService:{
    create:async data=>game={...data,id:'echo'},getById:async()=>game,
  }});
  const send=message=>agent.handleMessage({sessionId:'echo',message});
  const plan=await send('先规划'+brief);
  assert.equal(game,undefined);
  assert.equal(plan.creationPlan.steps[0].action.params.melody,'C4 E4 G4 C5');
  const result=await send('执行计划');
  assert.equal(result.creationPlan.status,'completed');
  assert.deepEqual(game.config.weave.route,weave.route);
  assert.deepEqual(result.checks[0].returnTrial,rehearseWorld({weave}));
  assert.deepEqual(result.checks[0].returnTrial[1].unlocked,['ember']);
  const {html}=await buildPlayableHtml(game);
  assert.match(html,/"requires":\s*"ember"/);
  assert.match(html,/pendingMarks/);
  assert.doesNotThrow(()=>new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]));
});

test('circular mark recipes need a starting event, and a blocked draft can be edited',async()=>{
  const cycle=[{remember:'ember',requires:'leaf'},{remember:'leaf',requires:'ember'}];
  assert.deepEqual(missingMarks(cycle),['ember','leaf']);
  assert.deepEqual(missingMarks([...cycle,{remember:'leaf'}]),[]);
  const agent=createAgent({provider:{apiKey:''}});
  const {creationPlan}=await agent.handleMessage({message:'先规划创建织境，持有余烬时点亮星点获得护盾',sessionId:'marks'});
  assert.equal(creationPlan.steps[0].status,'blocked');
  const params=creationPlan.steps[0].action.params;
  params.rules.push({when:'dash',then:'score',remember:'ember'});
  const fixed=await agent.handleMessage({message:'更新第 1 步参数',sessionId:'marks',planId:creationPlan.revision,planEdit:{index:0,params}});
  assert.equal(fixed.creationPlan.steps[0].status,'pending');
});

test('localized continuations save as independent drafts and export with their rule layers',async()=>{
  const {languages,translator} = await import('../../web/src/i18n/locale.js');
  const agent=createAgent({provider:{apiKey:''},gameService:{
    create:async data=>({...data,id:'localized'}),
  }});
  const run={path:'',round:1,dashes:3,lights:4,frames:201,hits:0,won:true};
  const {options}=directChapters(weaveChapters({weave}),run);
  for (const locale of Object.keys(languages)) {
    const tr=translator(locale);
    for (const {chapter,greeting,key} of options) {
      const node={...chapter,title:tr(chapter.title),line:tr(greeting)};
      const {game,error}=await agent.runEditorTool('weave_world',{...weave,voyage:[node]},'lang');
      assert.ok(game,locale+' '+error);
      const saved=game.config.voyage[0];
      assert.equal(saved.line,node.line);
      assert.equal(saved.title,node.title);
      assert.equal(saved.spec.rules[1].requires,key);
      const {html}=await buildPlayableHtml(game);
      assert.ok(html.includes(node.title));
    }
  }
});
