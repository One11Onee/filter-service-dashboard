import { test } from "node:test";
import assert from "node:assert/strict";
import D from "../app/domain.js";
import { shortcuts, selection } from "../app/calendar.js";

test("M3 count Saturday morning, exclude Sunday, include overrides and clamp month", () => {
  const opt = (day, cfg) => Object.fromEntries(shortcuts(day, D.calendar(cfg || {})).dates);
  assert.equal(opt("2026-12-25")["Next working day"], "2026-12-26");
  assert.equal(opt("2026-12-25")["In 3 working days"], "2026-12-29");
  assert.equal(opt("2026-12-25",{ HOLIDAY_EXTRA:"2026-12-26", WORK_EXTRA:"2026-12-27" })["Next working day"], "2026-12-27");
  assert.equal(opt("2028-01-31")["Next month"], "2028-02-29");
  assert.equal(opt("2026-12-31")["Next week (Mon)"], "2027-01-04");
  assert.equal(shortcuts("2026-12-26").provisional,true);
});
test("M3 filtered and archived rows never remain selected",()=>{
  assert.deepEqual([...selection([{id:"1"},{id:"2",archived:true}],new Set(["1","2","3"]))],["1"]);
});
test("M4 reject empty print defaults, incorrect notice dates, invalid delays and conflicting overrides",()=>{
  const cfg={PRINT:"0,1",NOTICE_START:"2026-12-28"};
  D.validateSettings(cfg);
  for (const patch of [{PRINT:""},{HIGHLIGHT:"1.5"},{WEEKLY_DAY:"7"},{NOTICE_END:"2026-12-27"},
    {AUTOSAVE_SECONDS:"61"},{HOLIDAY_EXTRA:"2027-02-29"},{WORK_EXTRA:"2027-01-02",HOLIDAY_EXTRA:"2027-01-02"}])
    assert.throws(()=>D.validateSettings({...cfg,...patch}));
});

import { readFileSync } from "node:fs";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
function fixture() {
  const ctx=vm.createContext({});
  for (const f of ["Domain","webApp","Code","Schedule","Delivery","Records","Split"])
    vm.runInContext(readFileSync("GAS/"+f+".gs","utf8"),ctx);
  return ctx;
}
test("M5 closed Saturday noon onwards, before noon eligible",()=>{
  const x=fixture();
  assert.ok(x.serviceHours_("2026-12-26",11));
  assert.ok(!x.serviceHours_("2026-12-26",12));
  assert.ok(!x.workday_("2026-12-27",{}));
  assert.ok(!x.workday_("2026-12-28",{HOLIDAY_EXTRA:"2026-12-28"}));
});
test("M5 send an all-clear when only inactive, archived, notified and snoozed rows remain",()=>{
  const x=fixture(), sent=[];
  const data=[["Name","Status","Filter ID","Machine Usage","Notification Status","Snooze Until"],
    ["Inactive","Pending Notification",1,false,false,""],["Closed","ARCHIVED",2,true,false,""],
    ["Done","Pending Notification",3,true,true,""],["Later","Pending Notification",4,true,false,"2026-12-29"]];
  const ss={getSheetByName:key=>{
    assert.ok(["Customers","Filters"].includes(key));
    return {getDataRange:()=>({getValues:()=>key==="Customers"
      ? [["No.","Name","Remark"],...data.slice(1).map(([name,,id])=>[id,name,""])]
      : [["Filter ID","Customer No.","Status","Machine Usage","Notification Status","Snooze Until","Next Change Date","Notification Date"],
        ...data.slice(1).map(([,status,id,...rest])=>[id,id,status,...rest,"",""])]})};
  }};
  Object.assign(x,{dispatchEmailWithFallback_:(...args)=>sent.push(args),Session:{getScriptTimeZone:()=>"Asia/Kuala_Lumpur"},
    Utilities:{formatDate:()=>"2026-12-28"},asDay_:d=>d,day_:()=>"2026-12-28",readConfigMap_:()=>({}),getTargetSpreadsheet_:()=>ss});
  const run=()=>x.processSingleSheetReminder_(ss,{DASHBOARD_URL:"https://example.invalid",TO_EMAIL:"a@example.invalid"},"RED");
  assert.equal(run(),true);
  assert.equal(sent.length,1);
  assert.match(sent[0][3],/All Clear/);
  assert.match(sent.shift()[4],/No pending filter reminders/);
  data.push(["Ready","Pending Notification",5,true,false,"2026-12-28"]);
  assert.equal(run(),true);
  assert.match(sent[0][4],/Ready/);
  assert.doesNotMatch(sent[0][4],/Inactive|Closed|Later/);
  assert.match(sent[0][4],/action=confirm&sheet=RED&id=5&rev=initial/);
});
test("M5 weekly retained for zero activity, exclude Test and escape names",()=>{
  const x=fixture();
  const render=events=>x.weeklyHtml_("2026-12-14","2026-12-20","2026-12-21",events,[]);
  const e={actor:"<A>",type:"notify",sheet:"RED",source:"Dashboard",cid:"1"};
  assert.match(render([{...e,source:"Test"},{...e,sheet:"TEST"}]),/No recorded activity/);
  const result=render([e,{...e,source:"Email"}]);
  assert.match(result,/50% by email/);
  assert.match(result,/&lt;A&gt;/);
  execFileSync(process.execPath,["beta-src/previews.mjs","--check"]);
});
test("M5 IT-only test, strip links & CC, no duplicate after successful Graph with failed telemetry",()=>{
  const x=fixture(), sent=[];
  Object.assign(x,{getTargetSpreadsheet_:()=>({}),readConfigMap_:()=>({ROLE_IT:"it@example.invalid"}),
    health_:()=>{throw Error("offline")},sendViaMsGraph_:(...args)=>sent.push(args)});
  const run=to=>x.dispatchEmailWithFallback_({},["staff"],["boss"],"Report","<a href='abc'>Action</a>","RED",null,to);
  assert.throws(()=>run("other@example.invalid"),/IT test/);
  assert.throws(()=>run("it@example.invalid,b@example.invalid"),/IT test/);
  run("it@example.invalid");
  assert.equal(sent.length,1);
  assert.equal(sent[0][1].length,0);
  assert.equal(sent[0][2],"[TEST] Report");
  assert.equal(sent[0][3],"Action");
});
test("M5 Graph failure uses one simulated MailApp delivery",()=>{
  const x=fixture(), sent=[];
  Object.assign(x,{getTargetSpreadsheet_:()=>({}),readConfigMap_:()=>({ROLE_IT:"it@example.invalid"}),Logger:{log(){}},
    health_(){},writeAuditLog_(){},sendViaMsGraph_(){throw Error("rejected")},
    Utilities:{base64Encode:s=>s,Charset:{},newBlob:()=>({getBytes:()=>[]})},MailApp:{sendEmail:m=>sent.push(m)}});
  x.dispatchEmailWithFallback_({},["staff"],["boss"],"Report","body","RED",null,"it@example.invalid");
  assert.equal(sent.length,1);
  assert.equal(sent[0].to,"it@example.invalid");
  assert.equal(sent[0].cc,"");
});
