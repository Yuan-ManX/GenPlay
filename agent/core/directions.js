import { randomUUID } from 'node:crypto';

// One short-lived channel per streaming creation. A session can outlive many
// requests, so a late edit must never be delivered to a subsequent run.
export class LiveDirections {
  #open = new Map();

  submit({sessionId,turnId,message}) {
    const channel=this.#open.get(sessionId);
    if (!channel || channel.id!==turnId || !channel.available()) return false;
    if (typeof message!=='string' || !message.trim() || message.trim().length>1500) return false;
    channel.push(message.trim());
    return true;
  }

  open({sessionId,emit,canRun,signal}) {
    if (!emit || !sessionId || signal?.aborted) return;
    const id=randomUUID();
    const queue=[];
    const delivered=[];
    let skipped=0;
    const channel={
      id,
      available:()=>canRun() && !signal?.aborted && queue.length+delivered.length<4,
      push(message) {
        queue.push(message);
        emit({type:'direction_queued',message});
      },
    };
    this.#open.set(sessionId,channel);
    emit({type:'direction_open',turnId:id});
    return {
      delivered,
      pending:()=>queue.length>0,
      skip(count=1) { skipped+=count; },
      drain() {
        if (!queue.length || !canRun()) return [];
        const changes=queue.splice(0);
        delivered.push(...changes);
        emit({type:'direction_read',changes,skipped,remaining:4-delivered.length});
        skipped=0;
        return changes;
      },
      close:()=>{
        this.#open.delete(sessionId);
        emit({type:'direction_closed',unread:queue.length});
      },
    };
  }
}
