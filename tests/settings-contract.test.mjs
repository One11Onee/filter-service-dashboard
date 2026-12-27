import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./split-fixture.mjs";

test("TEST settings round-trip through IT_Config, profile and audit, including restoration",()=>{
 const {run,data,calls}=fixture(true);
 const initial=run("settings").fields;
 const patch={PRINT:"1,2",AUTOSAVE_SECONDS:"19",NOTICE:"QA notice",NOTICE_START:"2026-12-24",
  NOTICE_END:"2026-12-26",HIGHLIGHT:"7",OPTIONS_RED_FILTER:"QA filter:123",
  OPTIONS_CYCLES:"123,245",HOLIDAY_EXTRA:"2027-01-08",WORK_EXTRA:"2027-01-10",
  MODE:"Read Only",WEEKLY_DAY:"6",WEEKLY_ENABLED:"TRUE",DAILY_DISABLED:"TRUE",NAME_IT:"QA owner"};
 for(const role of ["ADMIN_A","ADMIN_H","ADMIN_L","BOSS"]){
   patch["SIM_NAME_"+role]="QA "+role;
   patch["SIM_ROLE_"+role]=role+"@example.invalid";
   for(const service of ["RED","GREEN"])patch["SIM_ACCESS_"+role+"_"+service]="View";
 }
 assert.deepEqual(Object.keys(initial).sort(),Object.keys(patch).sort());
 const check=(base,values)=>{
    assert.equal(run("configure",{base,patch:values}).ok,true);
    const read=run("settings").fields;
    for(const [k,v] of Object.entries(values)){
      assert.deepEqual(data.IT_Config.filter(row=>row[0]===k).map(row=>row[1]),[v],k);
      assert.equal(read[k],v,k);
      assert.ok(data._Audit_Log.at(-1)[6].split(", ").includes(k),k);
    }
 };
 check(initial,patch);
 const s=run("session");
 assert.equal(s.actor,patch.NAME_IT);
 assert.equal(s.canEdit,false);
 assert.equal(s.notice,patch.NOTICE);
 assert.equal(s.print,patch.PRINT);
 assert.equal(s.autosave,19);
 assert.equal(s.highlight,7);
 assert.equal(s.options.filterCycles["QA filter"],123);
 assert.deepEqual(s.options.cycles,[123,245]);
 assert.ok(s.calendar.off.includes(patch.HOLIDAY_EXTRA));
 assert.ok(s.calendar.work.includes(patch.WORK_EXTRA));
 assert.ok(run("session",{email:patch.SIM_ROLE_ADMIN_A}).error);
 assert.ok(run("configure",{base:initial,patch:{NOTICE:"stale"}}).error);
 check(patch,initial);
 assert.equal(run("session").canEdit,true);
 assert.equal(calls(),2);
});
