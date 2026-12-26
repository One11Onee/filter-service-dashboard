import test from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./split-fixture.mjs";
test("split TEST bundle rejects other services, identity overrides and mail",()=>{
  const {run,data,calls}=fixture();
  assert.equal(run("session").canEdit,true);
  for(const extra of [{sheet:"RED"},{sheet:"GREEN"},{viewAs:"IT"},{email:"other@example.invalid"},{token:"wrong"},{source:"Email"}])
    assert.ok(run("session",extra).error);
  for(const action of ["link","testMail","unknown"])assert.ok(run(action).error);
  assert.ok(run("configure",{base:{},patch:{GREEN_SHEET_ID:"other"}}).error);
  data.IT_Config.push(["MAIL_ENABLED",true]);
  assert.ok(run("read").error);
  assert.equal(calls(),0);
});
test("sorted and sparse sheets target the right filter, log and deduplicate",()=>{
  const {run,data,calls}=fixture();
  const base=run("read").rows[0];
  const batch={batch:"a".repeat(36),ops:[{id:base.id,type:"notify",base}]};
  assert.equal(run("save",batch).delta[0].notified,true);
  assert.equal(data.Filters[2][9],true);
  assert.equal(data.Filters[3][9],false);
  assert.equal(data._Audit_Log[1][9],"3");
  assert.equal(run("save",batch).reload,true);
  assert.equal(calls(),1);
});
test("adding siblings reserves numbers from unlinked customers and shares one customer",()=>{
  const {data,save}=fixture();
  const result=save(["A","B"].map(item=>({type:"create",cid:"Ctemp",
    values:{name:"Another",last:"2026-12-01",days:180,item}})));
  assert.equal(result.delta.length,2);
  assert.equal(data.Customers.length,4);
  assert.deepEqual(data.Customers[3],[10,"Another",""]);
  assert.deepEqual(data.Filters.slice(-2).map(r=>r.slice(0,2)),[[6,10],[7,10]]);
  assert.equal(data._Audit_Log.length,3);
});
test("shared edits reload siblings, manual conflicts and orphans stop writes",()=>{
  const {run,data,save,calls}=fixture();
  const base=run("read").rows[0];
  const edit={type:"update",id:base.id,base,values:{remark:"Common"}};
  assert.equal(save([edit]).reload,true);
  assert.deepEqual(run("read").rows.map(r=>r.remark),["Common","Common"]);
  data.Customers[1][2]="Emergency edit";
  assert.ok(save([edit]).error);
  data.Filters[2][1]=777;
  assert.ok(run("read").error);
  assert.equal(calls(),1);
});
test("archive and restore retain customer and filter IDs",()=>{
  const {run,data,save}=fixture();
  for(const type of ["archive","restore"]){
    const base=run("read").rows[0];
    assert.equal(save([{type,id:base.id,base}]).delta[0].archived,type==="archive");
    assert.deepEqual(data.Filters[2].slice(0,2),[5,1]);
  }
});
test("M2: undo uses the persisted batch id and operation group, without undoing siblings",()=>{
  const {run,save,calls}=fixture();
  const [a,b]=run("read").rows;
  const batch="b".repeat(36);
  const saved=run("save",{batch,ops:[a,b].map(base=>({id:base.id,type:"notify",base,group:"g"+base.id}))});
  assert.equal(saved.delta.length,2);
  const result=save([{type:"reverse",target:batch,group:"g"+b.id}]);
  assert.equal(result.error,undefined);
  assert.deepEqual(run("read").rows.map(x=>x.notified),[true,false]);
  assert.equal(calls(),2);
});
test("M2: stale same-field edit fails and independent edits survive",()=>{
  const {run,save,calls}=fixture();
  const [a,b]=run("read").rows;
  const edit=(base,item)=>({type:"update",id:base.id,base,values:{item}});
  assert.ok(save([edit(a,"A1")]).delta);
  assert.ok(save([edit(a,"A2"),edit(b,"B2")]).error);
  assert.ok(save([edit(b,"B1")]).delta);
  assert.deepEqual(run("read").rows.map(x=>x.item),["A1","B1"]);
  assert.equal(calls(),2);
});
test("M2: twenty fictional creates use one Sheets batchUpdate with twenty receipts",()=>{
  const {run,calls,data}=fixture();
  const batch="c".repeat(36);
  const ops=Array.from({length:20},(_,i)=>({type:"create",cid:"C"+i,group:"test-"+i,
    values:{name:"Sample "+i,item:"A",last:"2026-12-01",days:180}}));
  const res=run("save",{batch,ops});
  assert.equal(res.delta.length,20);
  assert.equal(run("save",{batch,ops}).reload,true);
  assert.equal(calls(),1);
  assert.equal(data._Audit_Log.length,21);
});
test("M2 successive shared remarks in one save write only the final customer value",()=>{
  const {run,save,calls,data}=fixture();
  const rows=run("read").rows;
  const update=(base,remark)=>({type:"update",id:base.id,base,values:{remark}});
  const ops=[...rows.map(r=>update(r,"First")), ...rows.map(r=>update({...r,remark:"First"},"Second"))];
  assert.equal(save(ops).reload,true);
  assert.equal(calls(),1);
  assert.equal(data.Customers[1][2],"Second");
  assert.deepEqual(run("read").rows.map(r=>r.remark),["Second","Second"]);
});
test("M4 TEST calendar and notices use conflict checks, never grant mail or user settings",()=>{
  const {run,calls}=fixture();
  const {fields}=run("settings");
  assert.ok(!("ROLE_IT" in fields || "MAIL_TEST" in fields));
  const patch={HOLIDAY_EXTRA:"2027-01-04",NOTICE_START:"2027-01-01",NOTICE_END:"2027-01-03"};
  const base=Object.fromEntries(Object.keys(patch).map(k=>[k,fields[k]]));
  assert.ok(run("configure",{base,patch:{...patch,NOTICE_END:"2026-12-31"}}).error);
  assert.equal(calls(),0);
  assert.ok(!run("configure",{base,patch}).error);
  assert.ok(run("session").calendar.off.includes("2027-01-04"));
  assert.ok(run("configure",{base,patch}).error);
  assert.equal(calls(),1);
});
