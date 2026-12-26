import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./split-fixture.mjs";

test("M4 test policy fields never grant access. Maintenance protects writes, IT can recover",()=>{
  const {run}=fixture(true);
  const edit = patch => {
    const {fields}=run("settings");
    const base=Object.fromEntries(Object.keys(patch).map(k=>[k,fields[k]]));
    return run("configure",{base,patch});
  };
  assert.ok(edit({SIM_ROLE_ADMIN_A:"other@example.invalid",SIM_ACCESS_ADMIN_A_RED:"Edit",MODE:"Maintenance"}).ok);
  assert.ok(run("session",{email:"other@example.invalid"}).error);
  assert.equal(run("session").canEdit,false);
  assert.ok(run("report",{kind:"daily",requestId:crypto.randomUUID()}).error);
  assert.ok(edit({MODE:"Normal"}).ok);
  assert.ok(run("session").canEdit);
  for(const key of ["ROLE_IT","TO_EMAIL","TEST_RECIPIENT","MAIL_ENABLED","SPLIT_IT_EMAIL","CC_EMAILS"])
    assert.ok(edit({[key]:"someone@example.invalid"}).error);
});
test("M5 two fictional examples are editor only and idempotent, no links or copies",()=>{
  const {run,box,sent}=fixture(true);
  assert.ok(run("report",{kind:"sample_daily",requestId:crypto.randomUUID()}).error);
  box.sendFictionalSamplesOnce();
  box.sendFictionalSamplesOnce();
  assert.equal(sent.length,2);
  for(const m of sent){
    assert.equal(m.to,"it@example.invalid");
    assert.ok(!m.cc && !m.bcc);
    assert.match(m.subject,/^\[TEST\]/);
    assert.doesNotMatch(m.htmlBody,/href|<script|<a\b|src=/i);
  }
});
test("M5 Graph first, pinned IT only, Google fallback only after a definite failure",()=>{
  const {run,box,sent}=fixture(true),graph=[];
  box.sendViaMsGraph_=(to,cc,subject,html)=>graph.push({to,cc,subject,html});
  const args={kind:"daily",requestId:crypto.randomUUID(),to:"ignored@example.invalid"};
  assert.equal(run("report",args).provider,"Graph");
  assert.equal(run("report",args).duplicate,true);
  assert.equal(graph.length,1);
  assert.equal(graph[0].to.join(),"it@example.invalid");
  assert.equal(graph[0].cc.length,0);
  assert.match(graph[0].html,/\/beta\/\?action=notify&sheet=TEST/);
  assert.equal(sent.length,0);
  box.sendViaMsGraph_=()=>{throw Object.assign(Error("unknown"),{uncertain:true})};
  assert.ok(run("report",{...args,requestId:crypto.randomUUID()}).error);
  assert.equal(sent.length,0);
  box.sendViaMsGraph_=()=>{throw Error("rejected")};
  assert.equal(run("report",{kind:"weekly",requestId:crypto.randomUUID()}).provider,"Google");
  assert.equal(sent[0].to,"it@example.invalid");
  assert.doesNotMatch(sent[0].htmlBody,/RED|GREEN/);
});
test("M5 opening a TEST link is read-only, one explicit confirm, stale link rejected",()=>{
  const {run,calls}=fixture(true);
  const args={type:"confirm",id:"5",rev:"initial",date:"2026-12-25",batch:crypto.randomUUID()};
  assert.equal(run("mailView",args).row.item,"A");
  assert.equal(calls(),0);
  assert.ok(run("mailCommit",args).delta);
  assert.ok(run("mailCommit",args).error);
  assert.equal(calls(),1);
  assert.equal(run("audit").events[0].source,"Email");
});

test("TEST calendar requests only public state and year, caches both years",()=>{
  const {box,run,props}=fixture(true);
  let calls=0;
  box.UrlFetchApp={fetch:url=>{
    calls++;
    assert.match(url,/holidays\?year=202[67]&state=SGR$/);
    const year = new URL(url).searchParams.get("year");
    return {getContentText:()=>JSON.stringify({meta:{state:"SGR"},data:Array.from({length:12},(_,i)=>({date:year+"-01-"+String(i+1).padStart(2,"0")}))})};
  }};
  assert.match(run("settings").health.Calendar,/12 dates/);
  run("settings");
  assert.equal(calls,2);
  assert.equal(JSON.parse(props.SGR_2027).length,12);
});
