import { runAgentLoop, runToolCall } from '@earendil-works/pi-agent-core';
import { createAssistantMessageEventStream } from '@earendil-works/pi-ai';

const text = value => ({ type:'text', text:value });
const action = ({id,name,args}) => ({type:'toolCall',id,name,arguments:args});
const contentText = message => message.content.filter(c => c.type === 'text').map(c => c.text).join('');

function assistant(model, value, calls) {
  return {
    role:'assistant', model:model.id, api:model.api, provider:model.provider, timestamp:Date.now(),
    content:[...(value ? [text(value)] : []), ...calls.map(action)],
    stopReason:calls.length ? 'toolUse' : 'stop',
    usage:{input:0, output:0, cacheRead:0, cacheWrite:0, totalTokens:0,
      cost:{input:0, output:0, cacheRead:0, cacheWrite:0, total:0}},
  };
}

// Only serialize the provider's chat protocol. Tool details, editor events and
// the kernel's tool inventory stay in the turn that owns them.
function toChat(message) {
  const {role,content} = message;
  if (role === 'toolResult') return {role:'tool', tool_call_id:message.toolCallId, content:contentText(message)};
  if (role !== 'assistant') return {role,content};
  const calls = content.filter(c => c.type === 'toolCall');
  const chat = {role,content:contentText(message) || null};
  if (calls.length) chat.tool_calls = calls.map(c => ({
    id:c.id, type:'function', function:{name:c.name, arguments:JSON.stringify(c.arguments)},
  }));
  return chat;
}

// Native progress is shared by local actions and model calls. Only publish
// stage names and counters, never arbitrary partial tool payloads.
function publishProgress(emit,tool,partial) {
  const data=partial?.details?.progress;
  if (!data || !['variants','replays','validation','rooms','patrols','courses'].includes(data.stage)) return;
  const {stage,completed,total}=data;
  if (Number.isSafeInteger(completed) && Number.isSafeInteger(total) && completed>=0 && completed<=total) {
    emit?.({type:'tool_progress',tool,stage,completed,total});
  }
}

export async function runAction(name, args, tool, signal, emit) {
  const tools = tool ? [tool] : [];
  const call = action({name,args,id:'local'});
  const {result} = await runToolCall(call, {
    onUpdate:partial=>publishProgress(emit,name,partial),
    tools, signal, context:{messages:[],tools},
    assistantMessage:{role:'assistant',content:[call],timestamp:Date.now(),stopReason:'toolUse'},
  });
  return result;
}

export async function runSession({provider, messages, tools, schemas, signal, emit, admit,
  canRun, onResult, finishTurn, directions, onDirection, transformContext, requiresReview}) {
  const model = {provider:'genplay',api:'openai-completions',id:provider.model};
  const prompts = messages.map(({role,content}) => role === 'assistant'
    ? assistant(model,content,[]) : {role,content,timestamp:Date.now()});
  let reply, failed;
  // A review consumes the action phase of this session. Its result can
  // still be explained by the provider. The next user turn starts fresh.
  let reviewing=false;
  // A malformed draft may be corrected once, with only its original tool
  // visible. Validation can fail before a native afterToolCall hook runs.
  let correcting, localCorrection;
  // Stream text through the same event loop as tool execution. Admit actions
  // only after the transport has validated the entire response.
  function streamTurn(model, context) {
    const stream = createAssistantMessageEventStream();
    const partial = assistant(model,'',[]);
    stream.push({type:'start',partial});
    const read = async () => {
      let value = '';
      // A checked, local correction still travels through the native action
      // loop. It uses one budget slot and has its own paired tool result.
      if (localCorrection && !reviewing && !signal?.aborted && !directions?.pending()) {
        const call=localCorrection;
        localCorrection=undefined;
        const message=assistant(model,'',admit([call]));
        stream.push({type:'done',reason:message.stopReason,message});
        return;
      }
      const available=reviewing ? [] : schemas();
      const visible=correcting ? available.filter(t=>t.name===correcting) : available;
      const {fullText,calls} = await provider.planTurn(context.messages.map(toChat), visible, signal, delta => {
        if (!value) stream.push({type:'text_start',contentIndex:0,partial});
        value += delta;
        stream.push({type:'text_delta',contentIndex:0,delta,partial:{...partial,content:[text(value)]}});
      });
      // Do not admit a now obsolete response. The loop polls steering
      // after this turn, even when the model only returned prose.
      const superseded=directions?.pending();
      if (superseded) directions.skip(calls.length);
      const requested=correcting ? calls.filter(c=>c.name===correcting).slice(0,1) : calls;
      const message = superseded ? assistant(model,'',[]) : assistant(model,fullText,admit(requested));
      if (value) stream.push({type:'text_end',contentIndex:0,content:fullText,partial:message});
      if (!calls.length && !superseded) reply = fullText.trim();
      stream.push({type:'done',reason:message.stopReason,message});
    };
    read().catch(() => {
      failed = true;
      const reason = signal?.aborted ? 'aborted' : 'error';
      stream.push({type:'error',reason,error:{...partial,stopReason:reason}});
    }).finally(() => stream.end());
    return stream;
  }
  await runAgentLoop(prompts, {messages:[],tools}, {
    model, toolExecution:'sequential', convertToLlm:messages => messages,
    transformContext,
    getSteeringMessages() {
      const changes=directions?.drain() || [];
      if (changes.length) {
        reply=undefined;
        localCorrection=undefined;
        onDirection(changes);
      }
      return changes.map(content=>({role:'user',content,timestamp:Date.now()}));
    },
    beforeToolCall({toolCall}) {
      if (reviewing || (correcting && correcting!==toolCall.name)) return {block:true,terminate:true,reason:'本轮正在等待确认。'};
      if (!canRun()) return {block:true,reason:'本轮已停止'};
      if (directions?.pending()) return {block:true,reason:'Skipped before execution. The creator changed direction.'};
    },
    afterToolCall({toolCall,isError}) {
      if (!isError && requiresReview?.(toolCall.name)) reviewing=true;
    },
    async finishTurn({toolResults}) {
      if (toolResults.length) await finishTurn(toolResults);
      if (!canRun()) return {action:'end'};
    },
  }, async event => {
    if (!directions?.pending() && event.type === 'message_update' && event.assistantMessageEvent.type === 'text_delta') {
      emit?.({type:'reply_token',chunk:event.assistantMessageEvent.delta});
    }
    if (event.type==='tool_execution_update') publishProgress(emit,event.toolName,event.partialResult);
    if (event.type === 'tool_execution_end') {
      const feedback=await onResult(event.toolCallId,event.toolName,event.result);
      if (event.isError && requiresReview?.(event.toolName)) {
        if (!correcting && feedback?.correctable) {
          correcting=event.toolName;
          if (feedback.retry?.name===correcting) localCorrection=feedback.retry;
        }
        else reviewing=true;
      }
    }
  }, signal, streamTurn);
  if (failed) throw new Error('模型回复未完成');
  return reply;
}
