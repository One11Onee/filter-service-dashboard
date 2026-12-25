import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const ctx = {};
vm.runInNewContext(readFileSync("GAS/Split.gs", "utf8"), ctx);
const { splitPlan_: split, joinSplit_: join, verifySplit_: verify } = ctx;
const data = () => [
  ["No.", "Name", "Remark", "Filter / Service Name", "Machine Usage", "Last Changed Date",
   "Change Cycle (Days)", "Next Change Date", "Notification Date", "Status", "Notification Status",
   "Approval Status", "Filter ID", "Contacted", "Contacted By", "Snooze Until", "Revision"],
  [2, "Example", "Note", "A", true, 45678, 180, 45858, 45844, "Normal", false, "", 14],
  [2, "Example", "Note", "B", false, 45678, 270, 45948, 45934, "Archived", true, true, 15, 45679, "User", 45682, "v1"],
  [3, "Example", "Other", "C", true, 45678, 180, 45858, 45844, "Normal", false, "", 16],
];
test("TEST groups by customer No. and preserves all columns across a sort", () => {
  const s = data(), p = split(s, "TEST");
  assert.equal(p.customers.length, 3);
  assert.equal(p.sameName.length, 1);
  [p.customers[1],p.customers[2]]=[p.customers[2],p.customers[1]];
  [p.filters[1],p.filters[3]]=[p.filters[3],p.filters[1]];
  assert.equal(verify(s, p), 3);
  p.filters[2][p.filters[0].indexOf("Status")] = "Normal";
  assert.throws(() => verify(s,p), /Field mismatch/);
});
test("emergency customer edit reaches both filters but not the namesake", () => {
  const p = split(data(),"TEST");
  p.customers[1][2] = "Edited in Sheets";
  const joined = join(p.customers, p.filters);
  assert.deepEqual(Array.from(joined.slice(1), r=>r[2]),["Edited in Sheets","Edited in Sheets","Other"]);
});
test("reject duplicate, missing, orphan and reassigned IDs", () => {
  for (const id of ["",14,"02",0]) {
    const s=data(); s[2][12]=id;
    assert.throws(()=>split(s,"TEST"),/Filter ID/);
  }
  const s=data(),p=split(s,"TEST");
  p.filters[1][1]=999;
  assert.throws(()=>join(p.customers,p.filters),/Filters row/);
  p.filters[1][1]=3;
  assert.throws(()=>verify(s,p),/Mapping/);
  p.customers.push(p.customers[1]);
  assert.throws(()=>join(p.customers,p.filters),/Customers row/);
});
test("surface name variants, never collapse conflicting remarks or drop unresolved rows",()=>{
  const s=data();s[2][1]=" example ";
  const p=split(s,"TEST");
  assert.equal(p.variants[0],3);
  assert.equal(verify(s,p),3);
  p.mapping.pop();
  assert.throws(()=>verify(s,p),/count/);
  s[2][2]="different";
  assert.throws(()=>split(s,"TEST"),/Conflicting/);
  s[2][1]="";
  assert.throws(()=>split(s,"TEST"),/Unnamed/);
});
test("legacy RED only merges with explicit mapping, invalid dates retained for review",()=>{
  const s=data().map(r=>r.slice(0,12));s[2][0]=4;s[1][5]=8446702;
  assert.equal(split(s,"RED").customers.length,4);
  const p=split(s,"RED",{customerByFilter:{4:2}});
  assert.equal(p.customers.length,3);
  assert.equal(p.review[0].row,2);
  assert.equal(verify(s,p),3);
});
test("GREEN preserves phone text, separate same names and empty reserved numbers",()=>{
  const s=data().map(r=>r.slice(0,12));s[2][0]=4;
  s[0][3]="Phone Number";s[1][3]="00123";
  for(const r of s)r.splice(4,1);
  s.push([5]);
  const p=split(s,"GREEN");
  assert.equal(p.customers.length,4);
  assert.equal(p.reserved.length,1);
  assert.equal(p.filters[1][2],"00123");
  assert.equal(verify(s,p),3);
});
