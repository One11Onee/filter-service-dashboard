import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync('beta-src/gate.mjs','utf8')
  .replace(/^import .*$/m,'')
  .replace('export async function onRequest','async function onRequest');
const origin = 'https://itsaso.sqrtone.com';
const admin = 'it@example.invalid';
test("Denied Beta navigation is a private standalone logout page, API stays JSON",async()=>{
  const ctx={URL,Response,createRemoteJWKSet:()=>({}),jwtVerify:async()=>({payload:{email:"other@example.invalid"}})};
  vm.runInNewContext(source,ctx);
  for(const path of ["/beta","/beta/","/beta/api"])for(const headers of [{},{"Cf-Access-Jwt-Assertion":"mock"}]){
    const r=await ctx.onRequest({env,request:new Request(origin+path+"?secret=fakePrivateData",{headers})});
    assert.equal(r.status,403);
    assert.match(r.headers.get("cache-control"),/no-store/);
    if(path.endsWith("api")){assert.equal((await r.json()).error,"IT access required");continue}
    const html=await r.text();
    assert.match(r.headers.get("content-type"),/text\/html/);
    assert.match(html,/href="\/cdn-cgi\/access\/logout"/);
    assert.doesNotMatch(html,/<script|fakePrivateData|example.invalid|dashboard\/main/);
  }
});
const env = {
  BETA_ACCESS_CONFIG:JSON.stringify({issuer:'https://example.cloudflareaccess.com',audience:'a'.repeat(64),admin}),
  BETA_SPLIT_URL:'https://script.google.com/macros/s/test/exec',BETA_SPLIT_TOKEN:'split',
  BETA_VIEW_URL:'https://script.google.com/macros/s/view/exec',BETA_VIEW_TOKEN:'view'
};
function fixture(){
  const calls=[];
  const context = {Response,URL,createRemoteJWKSet:()=>({}),jwtVerify:async email=>({payload:{email}}),
    fetch:async (url,opts)=>{
      const b=JSON.parse(opts.body);calls.push({url,b});
      return Response.json(b.action==='session'?{role:'IT',admin:true,it:true,email:admin,service:b.sheet,
        sheets:b.sheet==='TEST'?['TEST']:['RED','GREEN'],canEdit:b.sheet==='TEST'}:{ok:true,_timing:{gas:95,lock:1}});
    }};
  vm.runInNewContext(source,context);
  const run=(body,who=admin)=>context.onRequest({env,request:new Request(origin+'/beta/api',{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json','Cf-Access-Jwt-Assertion':who},body:JSON.stringify(body)})});
  return {calls,run};
}
test('M1: no privileged action reaches either production sheet',async()=>{
  const {calls,run}=fixture();
  for(const sheet of ['RED','GREEN'])for(const action of ['configure','save','link','testMail','audit','history','settings','report','mailView','mailCommit'])
    assert.equal((await run({sheet,action})).status,403);
  for(const extra of [{source:'Email'},{viewAs:'IT'},{token:'x'},{email:admin},{sheet:'other'}])
    assert.equal((await run({action:'session',...extra})).status,403);
  assert.equal((await run({action:'session'},'other@example.invalid')).status,403);
  assert.equal(calls.length,0);
});
test('M1: TEST and view-only services use distinct routes and tokens',async()=>{
  const {calls,run}=fixture();
  for(const sheet of ['TEST','RED','GREEN']){
    const result=await (await run({action:'session',sheet,ops:['unused']})).json();
    assert.equal(result.canEdit,sheet==='TEST');
    assert.deepEqual(result.sheets,['TEST','RED','GREEN']);
    const {url,b}=calls.at(-1);
    assert.equal(url,sheet==='TEST'?env.BETA_SPLIT_URL:env.BETA_VIEW_URL);
    assert.equal(b.token,sheet==='TEST'?'split':'view');
    assert.equal(b.ops,undefined);
  }
  assert.equal((await run({action:'save',ops:[{}],batch:'b'.repeat(36)})).status,403);
  assert.equal((await run({action:'save',sheet:'TEST',ops:[{}],batch:'b'.repeat(36)})).status,200);
});
test('M1: production reader rejects writes before accessing Google Sheets',()=>{
  const box={PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='VIEW_IT'?admin:'view'})},
    ContentService:{MimeType:{},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})}};
  const viewer=readFileSync('beta-src/Viewer.gs','utf8');
  assert.doesNotMatch(viewer,/SpreadsheetApp|batchUpdate|MailApp|UrlFetchApp/);
  vm.runInNewContext(viewer,box);
  for(const sheet of ['RED','GREEN','TEST'])for(const action of ['save','configure','link','testMail']){
    const obj=box.doPost({postData:{contents:JSON.stringify({action,sheet,email:admin,token:'view'})}});
    assert.ok(obj.error);
  }
});

test("M5 reject recipient injection and never forward identity overrides",async()=>{
  const {run,calls}=fixture();
  const args={sheet:"TEST",action:"report",kind:"daily",requestId:crypto.randomUUID()};
  assert.equal((await run({...args,email:"fake@example.invalid"})).status,403);
  assert.equal((await run({...args,to:"other@example.invalid",cc:["staff"]})).status,200);
  assert.equal(calls.length,1);
  assert.equal(calls[0].b.to,undefined);
  assert.equal(calls[0].b.cc,undefined);
  assert.equal(calls[0].b.email,admin);
});

test("TEST forwards numeric timing only, no-store replies and no client identity overrides",async()=>{
  const {calls,run}=fixture();
  const res=await run({action:"audit",sheet:"TEST"});
  assert.equal(res.status,200);
  assert.equal(calls[0].b.measure,true);
  assert.equal(res.headers.get("cache-control"),"private, no-store");
  assert.match(res.headers.get("server-timing"),/^google;dur=\d+, gas;dur=95, lock;dur=1$/);
  assert.deepEqual(await res.json(),{ok:true});
  const session=await run({action:"session",sheet:"TEST"});
  const missing=await session.json();
  assert.equal(missing._betaTiming.gas,undefined);
  assert.ok(Number.isInteger(missing._betaTiming.google));
  const saved=await run({action:"save",sheet:"TEST",ops:[{}],batch:"b".repeat(36)});
  const payload=await saved.json();
  assert.equal(payload._timing,undefined);
  assert.equal(payload._betaTiming.gas,95);
  assert.equal(payload._betaTiming.lock,1);
  for(const extra of [{email:""},{source:null},{token:false}])
    assert.equal((await run({action:"session",...extra})).status,403);
  assert.equal(calls.length,3);
});
