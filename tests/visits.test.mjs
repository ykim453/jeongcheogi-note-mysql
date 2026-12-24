import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {runInNewContext} from "node:vm";

const source = await readFile(new URL("../Client/visits.js",import.meta.url),"utf8");
const settle = () => new Promise(resolve=>setImmediate(resolve));
function fixture({search="",blocked=false,hash=""}={}) {
  let time = Date.parse("2026-01-01T14:59:59Z");
  const requests=[], events={}, storage=new Map();
  const listen=(type,callback)=>{ events[type]=callback; };
  const toggle={addEventListener:listen};
  const window={addEventListener:listen};
  const document={visibilityState:"visible",getElementById:()=>toggle,addEventListener:listen};
  let report;
  const context={
    document,window,location:{hash,search},crypto,AbortSignal,URLSearchParams,
    navigator:{onLine:true,globalPrivacyControl:blocked},Date:{now:()=>time},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    fetch:async(url,init)=>{requests.push({url,...init});return {ok:true,json:()=>({})};},
    showVisitInsights:callback=>{report=callback;}
  };
  const start=runInNewContext(source+"\nstartVisitMetrics",context);
  const open=()=>start("study",()=>({enabled:true,url:"https://test.supabase.co",publishableKey:"public"}));
  open();
  return {requests,events,storage,toggle,open,report,next:()=>{time+=1000;}};
}
test("deduplicates in KST without sending account or study information",async()=>{
  const f=fixture({hash:"#capture=do-not-send"});
  await settle(); f.open(); await settle();
  assert.equal(f.requests.length,1);
  const req=f.requests[0];
  assert.equal(req.referrerPolicy,"no-referrer");
  assert.equal(req.credentials,"omit");
  const body=JSON.parse(req.body);
  assert.deepEqual(Object.keys(body).sort(),["p_site","p_visitor"]);
  assert.equal(body.p_site,"study");
  f.next(); await f.events.visibilitychange();
  assert.equal(f.requests.length,2);
  assert.equal(f.requests[1].body,req.body);
  f.toggle.checked=false; f.events.change(); f.open(); await settle();
  assert.equal(f.requests.length,2);
  f.toggle.checked=true; f.events.change(); await settle();
  assert.notEqual(f.requests[2].body,req.body);
});
test("private dashboard, privacy signal and migration do not record visits",async()=>{
  for (const options of [{search:"?insights=1"},{blocked:true},{hash:"#migration-receive=testing"}]) {
    const f=fixture(options);
    await settle();
    assert.equal(f.requests.length,0);assert.equal(f.storage.size,0);
    if (f.report) {
      await f.report("dummy");
      assert.equal(f.requests[0].method,"POST");
      assert.equal(f.requests[0].url,"https://test.supabase.co/rest/v1/rpc/study_visit_report");
    }
  }
});
