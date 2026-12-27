import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

function cacheFixture(){
  const source=readFileSync("app/panel.js","utf8");
  const ctx={};
  vm.runInNewContext(source.slice(source.indexOf("let snapshot"),source.indexOf("const csv=")),ctx);
  return ctx;
}
const entry={fields:{PRINT:"0,1"},health:{}};
test("IT preload and open share a request, repeated open reuses the result",async()=>{
  const c=cacheFixture();
  let count=0;
  const get=async action=>{assert.equal(action,"settings");count++;return entry};
  const one=c.warmSettings(get);
  assert.equal(one,c.warmSettings(get));
  await one;
  assert.equal(await c.warmSettings(get),entry);
  assert.equal(count,1);
});
test("Changing service invalidates even an in-flight settings response",async()=>{
  const c=cacheFixture();
  let resolve;
  const old=c.warmSettings(()=>new Promise(r=>resolve=r));
  await Promise.resolve();
  c.clearSettings();
  const fresh={fields:{},health:{}};
  await c.warmSettings(()=>fresh);
  resolve(entry);
  await assert.rejects(old,/Session changed/);
  assert.equal(await c.warmSettings(()=>entry),fresh);
});
test("Settings can retry after a failed preload",async()=>{
  const c=cacheFixture();
  await assert.rejects(c.warmSettings(()=>{throw Error("offline")}),/offline/);
  assert.equal(await c.warmSettings(()=>entry),entry);
});
