// Run node beta-src/build.cjs first. Route all requests locally, including the backend.
const {chromium}=require("playwright-core"),fs=require("node:fs"),assert=require("node:assert/strict");
(async()=>{
 const {fixture}=await import("./split-fixture.mjs");
 const {run,data,calls}=fixture(true);
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
 try {
  const p=await browser.newPage({viewport:{width:1366,height:768}});
  p.setDefaultTimeout(6000);
  let offline=false;
  const errors=[],requests=[];
  p.on("pageerror",e=>errors.push(e.message));
  await p.route("**/*",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/beta/")return route.fulfill({body:fs.readFileSync(".test-build/mounted.html"),contentType:"text/html"});
    if(path==="/logo.png")return route.fulfill({path:"logo.png"});
    if(path!=="/beta/api")return route.abort();
    const body=route.request().postDataJSON(), {action,sheet}=body;
    requests.push(action);
    assert.equal(sheet,"TEST");
    if(offline && action==="save")return route.abort();
    const result=run(action,body);
    if(result.error) console.log("mock rejected",action,result.error);
    const profile=action==="session"?result:result.profile;
    if(profile)Object.assign(profile,{beta:true,service:"TEST",sheets:["TEST","RED","GREEN"]});
    return route.fulfill({json:result});
  });
  const open=()=>p.goto("http://localhost/beta/");
  const notify=p.locator("#recordsTable [data-act=notify]").first();
  await open();
  await notify.waitFor();
  assert.deepEqual(requests,["read"]);
  await p.click("#panel"); await p.getByText("General",{exact:true}).click();
  await p.fill('[name=AUTOSAVE_SECONDS]',"1");
  await p.fill('[name=NOTICE]',"QA only");
  p.on("dialog", d=>d.accept());
  await p.click("dialog [type=submit]");
  await p.locator("#notice").getByText("Got it").click();
  await p.reload();await notify.waitFor();
  assert.equal(await p.locator("#notice").isVisible(),false);
  assert.equal(run("settings").fields.AUTOSAVE_SECONDS,"1");
  await notify.click();
  await p.locator("#island button").click();
  assert.equal(data._Audit_Log.length,2);
  await notify.click();
  await p.getByText(/All changes saved/).waitFor();
  assert.equal(data._Audit_Log.length,3);
  await p.locator("#island button").click();
  await p.waitForFunction(()=>!document.querySelector("#sync").offsetHeight);
  assert.equal(data._Audit_Log.length,4);
  offline=true;
  await notify.click();
  await p.click("#sync");
  await p.getByText("Waiting to sync",{exact:true}).waitFor();
  offline=false;
  await p.reload();
  await p.getByText(/All changes saved/).waitFor();
  assert.equal(data._Audit_Log.length,5);
  const untouched=run("read").rows.find(row=>!row.notified && !row.revision);
  assert.ok(untouched);
  await p.goto("http://localhost/beta/?action=confirm&sheet=TEST&id="+untouched.id+"&rev=initial");
  await p.locator("dialog [type=submit]").waitFor();
  assert.equal(data._Audit_Log.length,5);
  await p.click("dialog [type=submit]");
  await p.getByText("Updated successfully").waitFor();
  assert.equal(data._Audit_Log.length,6);
  assert.equal(run("audit").events[0].source,"Email");
  console.log("Isolated mounted UI passed",requests.join(","),calls(),"mock writes");
  for(let i=10;i<=149;i++){
    data.Customers.push([i,"Community Management "+i,"Fictional note for print checks"]);
    for(let j=0;j<3;j++)data.Filters.push([i*3+j,i,"Carbon "+j,true,"2025-01-01",180,"","","Normal",false]);
  }
  await open(); await p.locator("#recordsTable tbody").nth(140).waitFor();
  await p.pdf({path:".test-build/report.pdf",preferCSSPageSize:true,printBackground:true});
  assert.deepEqual(errors,[]);
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
