import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { openDB } from './db.mjs';
import worker from './worker.mjs';

async function call(DB,[route,body]) {
  // An in-memory Web Request. No HTTP server or internet needed for these tests.
  const req = new Request('http://localhost/api/'+route,body===undefined ? {} :
    {method:'POST',body:JSON.stringify(body)});
  const response=await worker.fetch(req,{DB});
  return {status:response.status,body:await response.json()};
}
const pay = (id,order=uuid(),event=uuid(),gross=2000)=>['donate',{id,order,event,gross}];
const refund = (id,order,event=uuid())=>['refund',{id,order,event}];
const create = (id,target=6000,opening=2000)=>['batches',{id,target,opening}];
const read = id=>['batches/'+id];

function expect(response,status=200) {
  assert.equal(response.status,status,JSON.stringify(response.body));
  if (status!==200) assert.ok(response.body.error);
  return response.body;
}

if (!isMainThread) {
  const db=openDB(workerData.filename);
  parentPort.on('message',async ({barrier,action})=>{
    if (!action) { db.close(); parentPort.close(); return; }
    // Every connection reaches this barrier before the four contenders start.
    if (Atomics.add(barrier,0,1)===3) Atomics.notify(barrier,0);
    while (Atomics.load(barrier,0)<4) {
      const seen=Atomics.load(barrier,0);
      if (seen<4 && Atomics.wait(barrier,0,seen,15000)==='timed-out')
        throw Error('Thread barrier timed out');
    }
    parentPort.postMessage(await call(db,action));
  });
  parentPort.postMessage('ready');
} else {
  const { test }=await import('node:test');

  test('RM20 confirmation, fee rounding, replay, payload tampering and zero-gap cases',async t=>{
    const db=openDB(':memory:');
    t.after(()=>db.close());
    const run=async(action,status)=>expect(await call(db,action),status);
    const id=uuid(),order=uuid(),event=uuid(),other=uuid();
    assert.equal((await run(create(id))).gap,4000);
    assert.equal((await run(create(id))).duplicate,true);
    await run(create(id,7000),409);
    assert.equal((await run(create(other,1000))).gap,0);
    await run(pay(other),409);
    await run(pay(id,order,event,100),400);
    await run(pay(id,order,event,1000.5),400);
    await run(pay(id,order,event,'2000'),400);
    await run(pay(id,order,'not-a-uuid'),400);
    await run(refund(id,order),409);
    await run(create(uuid(),-1,0),400);
    assert.equal((await run(read(id))).entries.length,0);
    const first=await run(pay(id,order,event));
    assert.deepEqual(first.entries,[{order,event,gross:2000,fee:160,net:1840,refunded:false}]);
    assert.equal(first.settled,3840);
    assert.equal(first.gap,2160);
    assert.equal(first.duplicate,false);
    assert.equal((await run(pay(id,order,event))).duplicate,true);
    const alternate=uuid();
    assert.equal((await run(pay(id,order,alternate))).duplicate,true);
    await run(pay(id,uuid(),alternate),409);
    await run(pay(id,uuid(),event),409);
    await run(pay(id,order,event,1900),409);
    await run(pay(id,order,uuid(),1900),409);
    await run(pay(other,order),409);
    await run(refund(id,order,event),409);
    await run(refund(other,order),409);
    const again=await run(read(id));
    assert.deepEqual(again,first);
    const second=await run(pay(id,uuid(),uuid(),1050));
    assert.equal(second.entries[1].fee,132);
    assert.equal(second.settled,4758);
    const reversed=await run(refund(id,order));
    assert.equal(reversed.settled,2918);
    assert.equal(reversed.gap,3082);
    assert.equal(reversed.entries.filter(r=>r.refunded).reduce((sum,r)=>sum+r.fee,0),160);
    assert.equal((await run(pay(id,order,event))).settled,2918);
  });

  test('100 independent batches × 4 threads × 3 simultaneous waves, then reopen and replay',
    {timeout:90000},async t=>{
    const root=mkdtempSync(join(tmpdir(),'ledger-regression-'));
    const filename=join(root,'test.sqlite');
    let db=openDB(filename);
    const pool=[];
    t.after(async()=>{
      await Promise.all(pool.map(w=>w.terminate()));
      db?.close();
      rmSync(root,{recursive:true,force:true});
    });
    await Promise.all(Array.from({length:4},async()=>{
      const w=new Worker(new URL(import.meta.url),{workerData:{filename}});
      pool.push(w);
      assert.deepEqual(await once(w,'message'),['ready']);
    }));
    async function race(...actions) {
      const barrier=new Int32Array(new SharedArrayBuffer(4));
      return Promise.all(pool.map(async(w,i)=>{
        const answer=once(w,'message');
        w.postMessage({barrier,action:actions[i]});
        return (await answer)[0];
      }));
    }
    const saved=[];
    let collisions=0, duplicatePays=0;
    for(let i=0;i<100;i++) {
      const id=uuid(),a=pay(id),b=pay(id);
      expect(await call(db,create(id,3840,2000)));
      // Two orders each cover the last RM18.40. Only one may be booked.
      const r1=await race(a,a,pay(id,a[1].order),b);
      assert.equal(r1.filter(r=>r.status===200 && !r.body.duplicate).length,1);
      assert.ok(r1.every(r=>r.status===200 || r.status===409));
      collisions+=r1.filter(r=>r.status===409).length;
      duplicatePays+=r1.filter(r=>r.status===200 && r.body.duplicate).length;
      const state=expect(await call(db,read(id)));
      assert.equal(state.entries.length,1);
      assert.equal(state.settled,3840);
      assert.equal(state.gap,0);
      const {order,event}=state.entries[0],win=pay(id,order,event);
      const loss=order===a[1].order?b:a;
      const r2=await race(win,pay(id,order),pay(id,order,uuid(),2100),pay(id,uuid(),event));
      assert.equal(expect(r2[0]).duplicate,true);
      assert.equal(expect(r2[1]).duplicate,true);
      expect(r2[2],409); expect(r2[3],409);
      assert.deepEqual(expect(await call(db,read(id))),state);
      const reversal=refund(id,order);
      const r3=await race(reversal,reversal,refund(id,order),refund(id,order));
      assert.equal(r3.filter(r=>!expect(r).duplicate).length,1);
      const back=expect(await call(db,read(id)));
      assert.equal(back.entries.length,1);
      assert.equal(back.settled,2000);
      assert.equal(back.gap,1840);
      assert.equal(back.entries[0].refunded,true);
      assert.equal(back.entries[0].fee,160);
      saved.push({id,win,loss,reversal,back});
    }
    await Promise.all(pool.map(async w=>{
      const exit=once(w,'exit');
      w.postMessage({});
      assert.deepEqual(await exit,[0]);
    }));
    pool.length=0;
    db.close();
    db=null;
    db=openDB(filename);
    for(const {id,win,loss,reversal,back} of saved) {
      assert.equal(expect(await call(db,win)).duplicate,true);
      assert.equal(expect(await call(db,reversal)).duplicate,true);
      expect(await call(db,loss),409);
      expect(await call(db,pay(id,loss[1].order)),409);
      assert.deepEqual(expect(await call(db,read(id))),back);
      const replacement=expect(await call(db,pay(id)));
      assert.equal(replacement.entries.length,2);
      assert.equal(replacement.settled,3840);
      assert.equal(replacement.gap,0);
    }
    t.diagnostic('100 batches, 1200 parallel requests, 100 first payments, '+collisions+
      ' over-limit responses, '+(duplicatePays+200)+' payment replays, 200 mismatches, '+
      '100 reversals, 300 refund replays. Reopened all batches and checked 400 retries.');
  });
}
