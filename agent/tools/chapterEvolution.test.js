import test from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../index.js';
import { buildPlayableHtml } from '../export/playableBuilder.js';
import engine, { weaveChapters, weaveConfig } from '../../web/src/gameplay/weave.js';
import { evolveChapter, readSailings, summarizeSailing, writeSailings } from '../../web/src/gameplay/chapterEvolution.js';

const canvas = {width:640,height:400};
const weave = weaveConfig({route:[[12,46],[25,46],[40,46],[60,46],[85,46]]});
const chapters = weaveChapters({weave});
const run = {round:3,path:'',won:true,signal:false,rescued:false,lights:5,hits:0,dashes:2,frames:150};

test('a finished voyage produces a playable continuation with an independent score',()=>{
  const s = engine.init(canvas,{weave},'real');
  assert.equal(summarizeSailing(s),null);
  engine.onPointer(s,600,184);
  for(let i=0;i<200 && !s.over;i++) engine.update(s,{});
  const summary = summarizeSailing(s);
  assert.equal(summary.lights,5);
  const {chapter} = evolveChapter(chapters,summary);
  assert.equal(chapter.title,'镜海');
  assert.equal(chapter.gate,'win');
  const draft = engine.init(canvas,{weave,voyage:[chapter]},undefined,null,1);
  assert.equal(draft.line,chapter.line);
  assert.equal(draft.spec.goal,'open');
  assert.equal(draft.memory.runs,0);
  assert.equal(weave.route[0][1],46);
});

test('recent distress and dash counts change tempo, motion, music and rules per chapter',()=>{
  const rush = evolveChapter(chapters,run);
  assert.equal(rush.chapter.spec.tempo,110);
  assert.equal(rush.chapter.spec.motion,'burst');
  assert.equal(rush.chapter.spec.rules[0].every,2);
  const loss = {...run,won:false,hits:3,round:1};
  const history=[loss,{...loss,round:2},{...run,path:'signal',round:2}];
  const recovery = evolveChapter(chapters,run,history);
  assert.equal(recovery.sample,3);
  assert.equal(recovery.chapter.spec.tempo,80);
  assert.equal(recovery.chapter.spec.voice,'bass');
  assert.equal(recovery.chapter.spec.route.length,3);
  assert.equal(recovery.chapter.spec.rules[0].then,'shield');
  const next = evolveChapter([...chapters,rush.chapter],run);
  assert.equal(next.chapter.parent,1);
  const signal = {...rush.chapter,gate:'signal'};
  const island = {...run,path:'signal'};
  assert.equal(evolveChapter([...chapters,rush.chapter,signal],island).chapter.parent,2);
  assert.equal(evolveChapter([...chapters,signal],island).chapter.parent,1);
  assert.equal(evolveChapter(chapters,island),null);
});

test('remembered runs survive reopening, cap at six and can be forgotten',t=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const store=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(k,v)=>store.set(k,v), getItem:k=>store.get(k), removeItem:k=>store.delete(k),
  }});
  t.after(()=>old ? Object.defineProperty(globalThis,'localStorage',old) : delete globalThis.localStorage);
  const game={id:'journal'};
  assert.ok(writeSailings(game,Array.from({length:8},(_,i)=>({...run,round:i+1}))));
  assert.deepEqual(readSailings({...game}).map(r=>r.round),[3,4,5,6,7,8]);
  assert.deepEqual(readSailings({id:'other'}),[]);
  assert.ok(writeSailings(game,[]));
  assert.deepEqual(readSailings(game),[]);
});

test('Agent composes a layered event that fires every second dash and survives export',async()=>{
  let game;
  const agent=createAgent({gameService:{
    create:async g=>game={...g,id:'cadence'},getById:async()=>game,
  }});
  agent.provider.apiKey='';
  await agent.handleMessage({sessionId:'music',message:'创建织境「风峡」，芦笛，每两次冲刺清空暗星并奏响风铃星芒'});
  const score=game.config.weave;
  assert.equal(score.voice,'reed');
  assert.deepEqual(score.rules,[{when:'dash',then:'clear',every:2,voice:'bell',motion:'burst'}]);
  const s=engine.init(canvas,game.config);
  engine.update(s,{shoot:true});
  assert.equal(s.rings.length,0);
  while(s.frame<51) engine.update(s,{});
  s.hazards.push({x:560,y:100,vy:0});
  engine.update(s,{shoot:true});
  assert.equal(s.hazards.length,0);
  assert.equal(s.rings.at(-1).motion,'burst');
  const sounds=[];
  engine.audio(s,{playNote:(_,voice)=>sounds.push(voice)});
  assert.equal(sounds.at(-1),'bell');
  assert.equal(engine.init(canvas,game.config).events.dash,0);
  const {html}=await buildPlayableHtml(game);
  assert.match(html,/"every":\s*2/);
});
