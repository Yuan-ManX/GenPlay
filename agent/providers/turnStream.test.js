import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTurn } from './turnStream.js';
import { createAgent } from '../index.js';

function streamed(...choices) {
  const data = choices.map(choice => 'data: ' + JSON.stringify({ choices:[choice] }) + '\r\n\r\n').join('');
  const bytes = new TextEncoder().encode(': hello\r\n\r\n' + data + 'data: [DONE]');
  return new Response(new ReadableStream({
    start(controller) {
      for (let i=0;i<bytes.length;i+=3) controller.enqueue(bytes.slice(i,i+3));
      controller.close();
    },
  }),{headers:{'Content-Type':'text/event-stream'}});
}
const fragment = (index,id,name,args) => ({index,id,function:{ name,arguments:args }});
const tools = (...tool_calls) => ({delta:{tool_calls}});
const finish = {delta:{},finish_reason:'tool_calls'};
const signal = new AbortController().signal;

test('incremental text and interleaved actions preserve order across UTF-8 boundaries',async()=>{
  const chunks = [];
  const turn = await readTurn(streamed(
    {delta:{content:'编排星海'}},
    tools(fragment(1,'b','play_','{"seed":'),fragment(0,'a','create_','{"name":"星')),
    tools(fragment(0,undefined,'game','海"}'),fragment(1,undefined,'test','42}')),finish,
  ), signal, text=>chunks.push(text));
  assert.deepEqual(chunks,['编排星海']);
  assert.deepEqual(turn.calls,[
    {id:'a',name:'create_game',args:{name:'星海'}},
    {id:'b',name:'play_test',args:{seed:42}},
  ]);
});

test('model can return a complete JSON turn when streaming is unavailable',async()=>{
  const r = Response.json({choices:[{message:{content:'已完成'},finish_reason:'stop'}]});
  assert.deepEqual(await readTurn(r,signal),{text:'已完成',calls:[]});
});

test('cut-off or malformed batches are never dispatched, even if the first action is valid', async t=>{
  const valid = fragment(0,'a','probe','{}');
  const responses = [
    streamed(tools(valid)),
    streamed(tools(valid),{delta:{},finish_reason:'length'}),
    streamed(tools(valid,fragment(1,'a','probe','{}')),finish),
    streamed(tools(valid,fragment(1,'b','probe','{')),finish),
    streamed(tools(valid,fragment(2,'b','probe','{}')),finish),
    streamed(tools(valid,fragment(1,'b','probe','[]')),finish),
    streamed(tools(valid,fragment(1,{},'probe','{}')),finish),
    streamed(tools(valid,fragment(1,'b',['probe'],'{}')),finish),
  ];
  const attempts = responses.length;
  t.mock.method(globalThis,'fetch',async()=>responses.shift());
  let writes = 0;
  const agent = createAgent({provider:{apiKey:'test',baseURL:'https://example.invalid'}});
  agent.tools.register({name:'probe',parameters:{type:'object'},execute:()=>{ writes++; return {ok:true}; }});
  for (let i=0;i<attempts;i++) {
    const r = await agent.handleMessage({sessionId:'broken',message:'生成新玩法'});
    assert.deepEqual(r.toolTrace,[]);
    assert.match(r.reply,/未完成/);
  }
  assert.equal(writes,0);
});

test('cancellation during a streamed reply discards even a fully received action',async()=>{
  const controller = new AbortController();
  const response = streamed(tools(fragment(0,'a','probe','{}')), {delta:{content:'开始试演'}}, finish);
  await assert.rejects(readTurn(response,controller.signal,()=>controller.abort()), {name:'AbortError'});
});

test('repeating a previously completed action id does not write twice', async t=>{
  const call = fragment(0,'a','probe','{}');
  t.mock.method(globalThis,'fetch',async()=>streamed(tools(call),finish));
  let writes = 0;
  const agent = createAgent({provider:{apiKey:'test',baseURL:'https://example.invalid'}});
  agent.tools.register({name:'probe',parameters:{type:'object'},execute:()=>{ writes++; return {ok:true}; }});
  const r = await agent.handleMessage({sessionId:'repeat',message:'创建草稿'});
  assert.equal(writes,1);
  assert.match(r.reply,/重复/);
});

test('failed creation does not redirect dependent edits to the focused game',async t=>{
  t.mock.method(globalThis,'fetch',async()=>streamed(tools(
    fragment(0,'a','create_game','{"name":"航线","genre":"shooter"}'),
    fragment(1,'b','edit_config_field','{"path":"player.speed","value":9}')),finish));
  let writes = 0;
  const agent = createAgent({provider:{apiKey:'test',baseURL:'https://example.invalid'},
    gameService:{ getById:async()=>({id:'old',genre:'shooter',config:{}}),update:async()=>{writes++;} }});
  agent.tools.register({name:'create_game',parameters:{type:'object'},execute:()=>({ok:false,error:'保存失败'})});
  const result = await agent.handleMessage({sessionId:'new',selectedGameId:'old',message:'新建再调速'});
  assert.equal(writes,0);
  assert.deepEqual(result.toolTrace,[{tool:'create_game',ok:false}]);
});
