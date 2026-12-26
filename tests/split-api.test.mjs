import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync, mkdtempSync, mkdirSync, cpSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

// Compile the same standalone bundle used by Apps Script without a live ID.
const dir = mkdtempSync(join(tmpdir(), "itsaso-split-"));
let src;
try {
  mkdirSync(join(dir,"GAS"));
  cpSync("GAS",join(dir,"GAS"),{recursive:true});
  execFileSync(process.execPath, [join(process.cwd(),"test-app.mjs"),"--split"], {
    cwd:dir, env:{...process.env, TEST_SPREADSHEET_ID:"synthetic_test_only_000000000000000000"}
  });
  src=readFileSync(join(dir,".test-build/SplitApi.gs"),"utf8");
} finally { rmSync(dir,{recursive:true,force:true}); }

function fixture(){
  const email="it@example.invalid";
  const data={
    Customers:[["No.","Name","Remark"],[1,"Demo","Note"],[9,"Reserved",""]],
    Filters:[["Filter ID","Customer No.","Filter / Service Name","Machine Usage","Last Changed Date",
      "Change Cycle (Days)","Next Change Date","Notification Date","Status","Notification Status",
      "Approval Status","Contacted","Contacted By","Snooze Until","Revision"],
      [],[5,1,"A",true,"2026-01-01",180,"","","Normal",false],
      [2,1,"B",true,"2026-01-01",180,"","","Normal",false]],
    IT_Config:[["ROLE_IT",email],["ENVIRONMENT","TEST"],["MAIL_ENABLED",false]],
    _Audit_Log:[Array(15).fill("").concat("Operation")]
  };
  let calls=0;
  const keys=Object.keys(data);
  const doc={getName:()=>"Itsaso - TEST",getId:()=>"mock",getSheetByName:name=>{
    assert.ok(keys.includes(name));
    const rows=data[name];
    return {
      getSheetId:()=>keys.indexOf(name),getLastRow:()=>rows.length,getMaxRows:()=>500,
      getDataRange:()=>({getValues:()=>rows}),
      getRange:(r,c,n=1,w=1)=>({
        getValue:()=>rows[r-1][c-1],
        getValues:()=>rows.slice(r-1,r-1+n).map(a=>a.slice(c-1,c-1+w)),
        createTextFinder:value=>({matchEntireCell:()=>({findNext:()=>rows.some(a=>a[c-1]===value)})})
      })
    };
  }};
  const box={
    SpreadsheetApp:{openById:()=>doc},
    LockService:{getScriptLock:()=>({tryLock:()=>true,hasLock:()=>true,releaseLock:()=>{}})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>({SPLIT_IT_EMAIL:email,SPLIT_BRIDGE_TOKEN:"token"})[k]})},
    ContentService:{MimeType:{},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
    Utilities:{formatDate:()=>"2026-12-25"},
    Sheets:{Spreadsheets:{batchUpdate:({requests})=>{
      calls++;
      for(const {updateCells:u,appendCells:a} of requests){
        if(u){
          const {sheetId,rowIndex,columnIndex}=u.start;
          const row=(data[keys[sheetId]][rowIndex]??=[]);
          row[columnIndex]=Object.values(u.rows[0].values[0].userEnteredValue)[0];
        }
        if(a)for(const row of a.rows)data[keys[a.sheetId]].push(row.values.map(x=>x.userEnteredValue.stringValue));
      }
    }}}
  };
  vm.runInNewContext(src,box);
  const run=(action,args={})=>box.doPost({postData:{contents:JSON.stringify({
    sheet:"TEST",email,token:"token",action,...args
  })}});
  let seq=0;
  return {run,data,calls:()=>calls,save:ops=>run("save",{ops,batch:String(++seq).padStart(36,"0")})};
}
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
