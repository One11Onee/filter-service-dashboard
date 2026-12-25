import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queue } from '../app/store.js';
import { setTimeout as wait } from 'node:timers/promises';
const noop=()=>{};
const op=i=>({id:String(i),type:'notify',group:crypto.randomUUID()});
test('manual save batches 20 edits, resetting the clock', async()=>{
  const writes=[];
  const q=queue(null,b=>writes.push(b),noop,noop);
  for(let i=1;i<=20;i++)await q.push([op(i)]);
  assert.equal(writes.length,0);
  assert.ok(q.seconds>0&&q.seconds<=10);
  await q.retry();
  assert.equal(writes.length,1);
  assert.equal(writes[0].ops.length,20);
  assert.equal(q.pending,false);
});
test('unsent undo removes the last operation only',async()=>{
  let sent;
  const q=queue(null,b=>{sent=b},noop,noop);
  const first=await q.push([op(1)]),second=await q.push([op(2)]);
  assert.equal(await q.cancel(first),false);
  assert.equal(await q.cancel(second),true);
  await q.retry();
  assert.deepEqual(sent.ops,first.ops);
  assert.equal(await q.cancel(first),false);
});
test('reconnect uses the original batch UUID after a lost acknowledgement',async()=>{
  const seen=[];
  const q=queue(null,b=>{seen.push(b.batch);if(seen.length===1)throw Error('offline')},noop,noop);
  await q.push([op(1)]);
  await q.retry();
  assert.equal(q.pending,true);
  await q.retry();
  assert.equal(q.pending,false);
  assert.equal(seen.length,2);
  assert.equal(seen[0],seen[1]);
});
test('failed readback retries idempotently',async()=>{
  const seen=new Set();let reads=0;
  const q=queue(null,b=>seen.add(b.batch),noop,()=>{if(!reads++)throw Error('offline')});
  await q.push([op(3)]);await q.retry();await q.retry();
  assert.equal(seen.size,1);assert.equal(reads,2);assert.equal(q.pending,false);
});
test('permanent conflict retains edits until explicit discard',async()=>{
  const q=queue(null,()=>{throw Object.assign(Error('conflict'),{permanent:true})},noop,noop);
  await q.push([op(1)]);await q.retry();
  assert.equal(q.blocked,true);assert.equal(q.pending,true);
  await assert.rejects(q.push([op(2)]));
  await q.discard();assert.equal(q.pending,false);
});
test('in-flight changes get a separate batch, without resending the first',async()=>{
  let resume;const writes=[];
  const q=queue(null,b=>{writes.push(b);if(writes.length===1)return new Promise(r=>resume=r)},noop,noop);
  await q.push([op(1)]);const send=q.retry();await wait(1);
  await q.push([op(2)]);resume();await send;await q.retry();
  assert.deepEqual(writes.map(b=>b.ops.length),[1,1]);
  assert.notEqual(writes[0].batch,writes[1].batch);
});
test('autosave actually fires once after idle',async()=>{
  let calls=0;const q=queue(null,()=>calls++,noop,noop,()=>1);
  await q.push([op(1)]);await q.push([op(2)]);
  await wait(1150);assert.equal(calls,1);assert.equal(q.pending,false);
});
import { afterSaveRead } from '../app/store.js';
test('stale shared remark triggers one additional read, not another write',async()=>{
  const ops=[{type:'update',base:{cid:'7'},values:{remark:'new'}}];
  let reads=0;
  const read=async()=>({rows:[{cid:'7',remark:'new'},{cid:'7',remark:++reads===1?'old':'new'}]});
  assert.equal((await afterSaveRead(read,ops)).mismatch,false);
  assert.equal(reads,2);
  assert.equal((await afterSaveRead(async()=>({rows:[]}),ops)).mismatch,true);
  assert.equal((await afterSaveRead(read,[])).mismatch,false);
  assert.equal(reads,3);
});
