// Offline checks. Run after node beta-src/build.cjs. No network or browser session.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import D from "../app/domain.js";
const read = path => readFileSync(path,"utf8");
const html = read(".test-build/mounted.html");
const version = JSON.parse(read("package.json")).version;
assert.ok(html.includes('name="version" content="'+version+'"'));
const {imports} = JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/)[1]);
assert.ok(imports["dashboard/main.js"]);
for (const [name,url] of Object.entries(imports)) {
  const code = Buffer.from(url.split(",")[1],"base64").toString();
  execFileSync(process.execPath, ["--input-type=module","--check"],{ input:code });
  assert.doesNotMatch(code,/fetch\("\/api"|itsaso-phase2/);
  if (name === "dashboard/main.js") assert.ok(code.includes("v"+version));
}
const rows = Array.from({length:1275},(_,i)=>({
  id:String(i+1),cid:String(1+i%389),name:"Fixture",item:"Carbon",last:"2026-06-15",
  days:180,usage:true,notified:false,contact:"",by:"",snooze:"",archived:false,remark:""
}));
const ctx={today:"2026-12-25",actor:"IT",role:"IT",senior:true,source:"Test"};
const before = JSON.stringify(rows);
const times=[];
for(let n=0;n<50;n++){
  const start=performance.now();
  const next=D.apply(rows,rows.slice(0,20).map(base=>({id:base.id,type:"notify",base})),ctx);
  const result=next.rows.map(r=>D.view(r,ctx.today));
  times.push(performance.now()-start);
  assert.equal(result.length,1275);
  assert.equal(result.filter(r=>r.notified).length,20);
}
assert.equal(JSON.stringify(rows),before);
console.log(version,Object.keys(imports).length,"modules, synthetic 1275 rows / 20 updates + recalc p95 ms",times.sort((a,b)=>a-b)[47].toFixed(2));
