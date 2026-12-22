import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from './api.js';

test('chat tolerates fragmented UTF-8, CRLF and a final done event without result', async t => {
  const bytes = new TextEncoder().encode('event: done\r\ndata: {"result":{"reply":"完成"}}\r\n\r\n');
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  })));
  const result = await api.chatStream('test', 's');
  assert.equal(result.reply, '完成');
});

test('chat does not replay after a disconnect, cancellation, SSE error or throttling', async t => {
  const responses = [
    () => { throw new TypeError('Disconnected'); },
    () => { throw new DOMException('cancelled', 'AbortError'); },
    () => new Response('event: error\ndata: {"error":"失败"}\n\n'),
    () => new Response('', { status: 429 }),
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => responses.shift()());
  for (const expected of [/Disconnected/, /cancelled/, /失败/, /429/]) {
    await assert.rejects(api.chatStream('test', 's'), expected);
  }
  assert.equal(fetch.mock.callCount(), 4);
});

test('plan revision and selected work travel with a streamed continuation', async t => {
  const events = [];
  t.mock.method(globalThis,'fetch',async (_,init)=>{
    assert.deepEqual(JSON.parse(init.body),{message:'继续计划',sessionId:'s',selectedGameId:'g',planId:'r1'});
    return new Response('event: hello\ndata: {"sessionId":"s"}\n\nevent: creation_plan\ndata: {"plan":{"revision":"r2"}}\n\nevent: done\ndata: {"result":{"creationPlan":{"revision":"r3"}}}\n\n');
  });
  const result = await api.chatStream('继续计划','s',{selectedGameId:'g',planId:'r1',onEvent:e=>events.push(e)});
  assert.equal(events[0].data.sessionId,'s');
  assert.equal(events[1].data.plan.revision,'r2');
  assert.equal(result.creationPlan.revision,'r3');
});

test('structured edits preserve numbers and nested event rules in a single request',async t=>{
  const planEdit = {index:0,params:{tempo:117,rules:[{when:'dash',then:'clear',every:2}]}};
  t.mock.method(globalThis,'fetch',async (_,init)=>{
    assert.deepEqual(JSON.parse(init.body),{message:'Update step 1',sessionId:'s',planId:'r1',planEdit});
    return new Response('event: done\ndata: {"result":{"creationPlan":{"revision":"r2"}}}\n\n');
  });
  const result = await api.chatStream('Update step 1','s',{planId:'r1',planEdit});
  assert.equal(result.creationPlan.revision,'r2');
});
