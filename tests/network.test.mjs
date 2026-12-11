import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SITES,planDay} from '../astro.mjs';
import {loadPeer,generateBrief,planWithTrace,PEER} from '../runtime/night-window.mjs';

const root = new URL('../',import.meta.url);
const selection = {date:'2026-12-11',siteA:SITES[0],siteB:SITES[1],threshold:-18};

test('the local planner and consented remote graph use only declared read-only artifacts', async t => {
  const calls=[];
  let mutation;
  t.mock.method(globalThis,'fetch',async (raw, options) => {
    const url=new URL(raw);
    assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers,undefined);
    assert.equal(options.body,undefined);
    assert.equal(options.method,undefined);
    calls.push(url.href);
    const peer=url.origin===PEER.origin;
    if (!peer) assert.equal(url.href,new URL('night_window.network.json',root).href);
    const path=peer? 'peer/'+url.pathname.split('/').at(-1):'night_window.network.json';
    const data=JSON.parse(await readFile(new URL(path,root)));
    if(peer && path.endsWith('network.json')) mutation?.(data);
    return Response.json(data);
  });
  for (const origin of [null,'https://not-the-partner.example','https://raw.githubusercontent.com.evil.example']) {
    await assert.rejects(loadPeer({approvedOrigin:origin}),/not approved/);
  }
  await assert.rejects(generateBrief({},{approved:false}),/approval/);
  await assert.rejects(generateBrief({plan:{totalMinutes:1}},{approved:true,modelFile:new Blob(['wrong'])}),/different size/);
  assert.equal(calls.length,0);
  const run=await planWithTrace(selection,{planDay});
  assert.deepEqual(run.plan,planDay(selection.date,selection.siteA,selection.siteB,-18));
  assert.equal(run.peerNote,null);
  assert.equal(calls.length,1);
  assert.deepEqual(run.trace.filter(x=>x.tool==='agent').map(x=>x.agent),['coordinator','solar_reader','overlap_reader']);
  await assert.rejects(planWithTrace(selection,{planDay},{peer:{name:PEER.name}}),/Unapproved/);
  const linked=await loadPeer({approvedOrigin:PEER.origin});
  assert.deepEqual(calls.slice(1),[PEER.base+'agent-manifest.json',PEER.base+'twilight_field_guide.network.json']);
  const second=await planWithTrace({...selection,privateContext:{contact:'LOCAL_ONLY'}},{planDay},{peer:linked});
  assert.ok(second.peerNote.label);
  assert.ok(second.trace.some(e=>e.agent==='duration_reader' && e.origin===PEER.origin));
  assert.equal(calls.length,3);
  assert.doesNotMatch(JSON.stringify([calls,second.trace]),/LOCAL_ONLY/);
  for(const [change,reason] of [
    [g=>{g.tools[1].tools=['field_editor'];},/cycle/],
    [g=>{g.max_steps=1;},/budget/],
    [g=>{g.tools[1].class='host_file_read';},/Unsupported/],
    [g=>{g.tools[1].tools=['https://other.example/network'];},/Unapproved/],
    [g=>{g.metadata.name='another';},/Invalid/],
  ]) {
    mutation=change;
    await assert.rejects(loadPeer({approvedOrigin:PEER.origin}),reason);
  }
});
