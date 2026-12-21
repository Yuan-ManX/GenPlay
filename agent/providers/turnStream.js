// Decode a complete planning response before admitting any action to the studio.
// Prose can stream immediately. Action arguments may span multiple UTF-8 chunks.
const maxBytes = 2 * 1024 * 1024;
const maxCalls = 64;

async function* events(response, signal) {
  const decoder = new TextDecoder('utf-8', { fatal:true });
  let buffer = '', size = 0;
  const json = response.headers.get('content-type')?.includes('application/json');
  const lines = [];
  function* parse(line) {
    if (line.startsWith('data:')) lines.push(line.slice(5).trimStart());
    if (!line && lines.length) {
      yield lines.join('\n');
      lines.length = 0;
    }
  }
  for await (const chunk of response.body) {
    signal.throwIfAborted();
    size += chunk.byteLength;
    if (size > maxBytes) throw new Error('模型响应过长');
    buffer += decoder.decode(chunk, {stream:true});
    if (json) continue;
    const split = buffer.split('\n');
    buffer = split.pop();
    for (const line of split) yield* parse(line.replace(/\r$/, ''));
  }
  buffer += decoder.decode();
  if (json) yield buffer;
  else {
    if (buffer) yield* parse(buffer.replace(/\r$/, ''));
    yield* parse('');
  }
}

export async function readTurn(response, signal, onText) {
  const calls = new Map();
  let text = '', finish;
  for await (const event of events(response, signal)) {
    if (event.trim() === '[DONE]') break;
    const data = JSON.parse(event);
    if (data.error) throw new Error('模型返回错误');
    const choice = data.choices?.find(c => (c.index ?? 0) === 0);
    if (!choice) continue;
    if (finish) throw new Error('模型响应包含重复的结束事件');
    const delta = choice.delta ?? choice.message ?? {};
    if (typeof delta.content === 'string' && delta.content) {
      text += delta.content;
      onText?.(delta.content);
    }
    for (const [position, part] of (delta.tool_calls || []).entries()) {
      const index = part.index ?? position;
      if (!Number.isInteger(index) || index < 0 || index >= maxCalls) throw new Error('操作序号无效');
      const call = calls.get(index) || {id:'',name:'',args:''};
      if (part.id != null) {
        if (typeof part.id !== 'string' || !part.id.trim()) throw new Error('操作标识无效');
        if (call.id && call.id !== part.id) throw new Error('操作标识冲突');
        call.id = part.id;
      }
      if ((part.function?.name != null && typeof part.function.name !== 'string') ||
          (part.function?.arguments != null && typeof part.function.arguments !== 'string')) {
        throw new Error('操作片段无效');
      }
      call.name += part.function?.name ?? '';
      call.args += part.function?.arguments ?? '';
      calls.set(index, call);
    }
    finish = choice.finish_reason;
  }
  signal.throwIfAborted();
  if (!calls.size && finish === 'stop') return {text,calls:[]};
  if (!calls.size || !['tool_calls','stop'].includes(finish)) throw new Error('创作计划未完整接收');
  // Reject a damaged batch before its first write, including repeated IDs.
  const seen = new Set();
  const actions = Array.from({length:calls.size}, (_, i) => {
    const call = calls.get(i);
    if (!call?.id || !call.name.trim() || seen.has(call.id)) throw new Error('操作清单不完整');
    seen.add(call.id);
    const args = JSON.parse(call.args);
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('操作参数无效');
    return { id:call.id, name:call.name, args };
  });
  return {text,calls:actions};
}
