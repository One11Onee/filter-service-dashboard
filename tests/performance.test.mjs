import test from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./split-fixture.mjs";

test("latest audit skips gaps, scans older pages only when needed",()=>{
  const {box,data,run}=fixture(true);
  for(let n=1;n<=6200;n++){
    const r=Array(16).fill("");
    r[3]=n; r[12]=n%10===0?1:2; r[13]=n%7?"notify":"";
    data._Audit_Log.push(r);
  }
  const expected=data._Audit_Log.slice(1).filter(r=>r[13]);
  const ids=arr=>arr.map(x=>String(x[3]));
  const ranges=[];
  const ss={getSheetByName:()=>({getLastRow:()=>6201,getRange:(row,col,n,w)=>{
    ranges.push([row,col,n,w]);
    return {getValues:()=>data._Audit_Log.slice(row-1,row-1+n).map(r=>r.slice(col-1,col-1+w))};
  }})};
  assert.deepEqual(Array.from(box.events_(ss,"TEST",300),x=>x.id),ids(expected.slice(-300)));
  assert.deepEqual(ranges,[[5690,11,512,6],[5690,1,512,4]]);
  assert.deepEqual(run("history",{cid:"1"}).events.map(x=>x.id),ids(expected.filter(r=>r[12]===1).slice(-60)).reverse());
  assert.deepEqual(run("settings").events.map(x=>x.id),ids(expected.slice(-5000)));
  assert.equal(box.events_(ss,"TEST").length,expected.length);
});
test("timing is optional and limited to numeric durations",()=>{
  const {run}=fixture(true);
  assert.equal(run("read")._timing,undefined);
  const r=run("read",{measure:true});
  assert.deepEqual(Object.keys(r._timing),["gas","lock"]);
  assert.ok(r._timing.gas>=r._timing.lock && r._timing.lock>=0);
  assert.equal(run("read",{measure:true,token:"wrong"})._timing,undefined);
});
