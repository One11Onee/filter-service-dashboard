// Run node beta-src/build.cjs first. Route all requests locally, including the backend.
const {chromium}=require("playwright-core"),fs=require("node:fs"),assert=require("node:assert/strict");
(async()=>{
 const {fixture}=await import("./split-fixture.mjs");
 const {run,data,calls}=fixture(true);
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
 try {
  const p=await browser.newPage({viewport:{width:1366,height:768}});
  p.setDefaultTimeout(13000);
  let offline=false,holdRead=false,releaseRead,failRead=false;
  const errors=[],requests=[];
  p.on("pageerror",e=>errors.push(e.message));
  // Exercise the mounted page and CSP with synthetic identity and local requests.
  const context={Response,URL,crypto:require("node:crypto").webcrypto,
    jwtVerify:async()=>({payload:{email:"it@example.invalid"}}),createRemoteJWKSet:()=>({})};
  require("node:vm").runInNewContext(fs.readFileSync(".test-build/mounted.mjs","utf8")
    .replace(/^import .*$/m,"").replace("export async function onRequest","async function onRequest"),context);
  const page=await context.onRequest({env:{BETA_ACCESS_CONFIG:JSON.stringify({
    issuer:"https://example.cloudflareaccess.com",audience:"a".repeat(64),admin:"it@example.invalid"})},
    request:new Request("https://itsaso.sqrtone.com/beta/",{headers:{"Cf-Access-Jwt-Assertion":"mock"}})});
  assert.equal(page.status,200);
  const html=await page.text(), headers=Object.fromEntries(page.headers);
  assert.ok(headers["content-security-policy"].includes("nonce-"));
  p.on("console",m=>{if(/violates.*content security policy/i.test(m.text()))errors.push(m.text().slice(0,145))});
  await p.route("**/*",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/beta/")return route.fulfill({body:html,headers});
    if(path==="/logo.png")return route.fulfill({path:"logo.png"});
    if(path!=="/beta/api")return route.abort();
    const body=route.request().postDataJSON(), {action,sheet}=body;
    assert.ok(!body.viewAs);
    requests.push(action);
    if(action==="read"&&holdRead)await new Promise(resolve=>releaseRead=resolve);
    if(action==="read"&&failRead)return route.fulfill({status:503,json:{error:"Test read unavailable"}});
    assert.equal(sheet,"TEST");
    if(offline && action==="save")return route.abort();
    const result=run(action,body);
    if(action==="settings")result.fields.SIM_ACCESS_ADMIN_H_RED="Edit";
    if(process.env.SHOTS && action==="settings"){
      delete result.health["Calendar 2026"];
      delete result.health["Calendar 2027"];
      Object.assign(result.health,{"Customers / Filters":"1281 records · 0 numbering issues",Audit:"8 Phase 2 events",Calendar:"Selangor 2026 · 18 dates",Graph:"Configured · Verify acceptance",Email:"2026-12-27T09:33:39Z · sample_weekly accepted by Graph"});
    }
    if(result.error)return route.fulfill({status:409,json:result});
    const profile=action==="session"?result:result.profile;
    if(profile)Object.assign(profile,{beta:true,service:"TEST",sheets:["TEST","RED","GREEN"]});
    if(action==="read")result._betaTiming={google:940,gas:725,lock:8};
    return route.fulfill({json:result,headers:{"Server-Timing":"google;dur=940"}});
  });
  const open=()=>p.goto("http://localhost/beta/");
  const notify=p.locator("#recordsTable [data-act=notify]").first();
  const welcome=async()=>{
    await p.waitForFunction(()=>document.querySelector("#welcome .welcome-logo")?.naturalWidth>0);
    assert.equal(await p.innerText("#welcome .welcome-title"),"Welcome, it");
    assert.equal(await p.locator('link[rel=icon]').getAttribute("href"),"/logo.png");
    assert.ok(await p.locator("#welcome .ios-spinner").isVisible());
    assert.equal(await p.locator("#snapshotPreview, #grid tbody").count(),0);
  };
  holdRead=true;
  await open();
  await welcome();
  holdRead=false;releaseRead();
  await notify.waitFor();
  await p.waitForFunction(()=>document.querySelector("#panel")&&!document.querySelector("#panel").hidden);
  await p.waitForTimeout(950);
  assert.deepEqual(requests,["read","settings"]);
  assert.equal(await p.locator("#as option[value=ADMIN_A]").textContent(),"View as: Atira");
  assert.equal(await p.locator("#as option[value=ADMIN_H]").textContent(),"View as: Hafila");
  assert.equal(await p.locator("#as option[value=ADMIN_L]").textContent(),"View as: Ms. Lai");
  assert.notEqual(await p.locator("#as option[value=IT]").textContent(),"View as: IT");
  await p.click("#panel");
  await p.locator("[data-open=mail]").waitFor();
  assert.equal(requests.filter(x=>x==="settings").length,1);

  const snap=async name=>{
    if(!process.env.SHOTS)return;
    await p.waitForTimeout(410);
    await p.locator("#modal").screenshot({path:".test-build/"+name+".png"});
  };
  await p.emulateMedia({colorScheme:"dark"});
  await snap("overview");
  // Every setting offered by the TEST server must have an editor in the form.
  const keys=Object.keys(run("settings").fields);
  assert.equal(keys.length,31);
  for(const k of keys) {
    const selector=k==="PRINT"?"[name=print0]":k==="OPTIONS_RED_FILTER"?"#modelsEdit":"[name="+k+"]";
    assert.ok(await p.locator("#ip "+selector).count(),k);
  }
  await p.click("[data-open=health]");
  await snap("health");
  await p.click('[data-page="health"] [data-open="performance"]');
  await p.locator("#perfView").waitFor();
  const text=await p.innerText("#perfView");
  for(const metric of ["725 ms","940 ms","8 ms","Cold start","API calls"])assert.ok(text.includes(metric),metric);
  assert.deepEqual(requests,["read","settings"]);
  await snap("performance");
  await p.click("#ipBack");
  await p.locator('[data-page="health"]').waitFor();
  await p.click("#ipBack");
  await p.click("[data-open=mail]");
  assert.equal(await p.locator(".ip-send:visible").count(),2);
  await snap("delivery");
  const preview=p.locator("details:has([data-preview=daily])");
  await preview.locator("summary").click();
  await preview.locator("iframe").waitFor();
  await preview.locator("summary").press("Enter");
  await preview.locator("summary").press("Enter");
  await p.waitForTimeout(300);
  assert.equal(await preview.locator("iframe:visible").count(),1);
  await preview.locator("summary").click();
  await preview.locator("iframe").waitFor({state:"hidden"});
  assert.equal(requests.includes("report"),false);
  if(process.env.SHOTS)assert.match(await p.locator("[data-page=mail]").innerText(),/17:33 MYT/);
  assert.equal(await p.locator("#ipTheme").count(),0);
  await p.click("[name=DAILY_DISABLED]");
  await p.click("[name=WEEKLY_ENABLED]");
  const weekday=p.locator("[data-page=mail] .ip-seg");
  const bounds=await weekday.boundingBox();
  const point=i=>[bounds.x+bounds.width*(i+.5)/6,bounds.y+bounds.height/2];
  await p.mouse.move(...point(0));await p.mouse.down();
  await p.mouse.move(...point(2),{steps:7});await p.mouse.up();
  assert.equal(await weekday.locator(":checked").inputValue(),"3");
  await p.getByText("Thu",{exact:true}).click();
  await snap("weekly");
  await p.click("#ipBack");
  await p.click("[data-open=calendar]");
  const date=p.locator("[data-calendar=HOLIDAY_EXTRA]");
  await date.locator("[type=date]").fill("2027-02-19");
  await date.locator("[data-adddate]").click();
  assert.ok((await date.innerText()).includes("2027-02-19"));
  await p.click(".ip-raw summary");
  await p.locator("#ipCSV").waitFor();
  await p.click(".ip-raw summary");
  await p.locator("#ipCSV").waitFor({state:"hidden"});
  await snap("dates");
  await p.click("#ipBack");
  await p.click("[data-open=print]");
  await p.click("[name=print2]");
  await snap("print-options");
  assert.ok(await p.locator(".ip-print i").first().evaluate(el=>el.offsetHeight===el.offsetWidth));
  await p.click("#ipBack");
  assert.equal(await p.locator("#hint-print").innerText(),"3 selected");
  await p.emulateMedia({colorScheme:"light"});
  await p.setViewportSize({width:390,height:844});
  await p.locator(".ip-scroll").evaluate(x=>x.scrollTop=0);
  await snap("compact");
  for(const id of ["people","usage","filters","health","audit","about"]){
    await p.click("[data-open="+id+"]");
    await p.waitForTimeout(330);
    if(id==="people"){
      await p.click('[data-role=ADMIN_A] summary');
      await p.fill('[name=SIM_NAME_ADMIN_A]',"Sample administrator");
      await p.locator('[data-role=ADMIN_A] .ip-seg').first().getByText("View",{exact:true}).click();
      await snap("permissions");
    }
    assert.ok(await p.locator(".ip-scroll").evaluate(x=>x.scrollWidth<=x.clientWidth+1),id);
    await p.click("#ipBack");
  }
  await p.setViewportSize({width:1366,height:768});
  await p.keyboard.press("Control+p");
  assert.equal(await p.locator("#ip[data-unsaved]").count(),1);
  await p.fill("#ipSearch","notice");
  assert.equal(await p.locator(".ip-row:visible").count(),1);
  await p.click("[data-open=general]");
  await p.fill('[name=AUTOSAVE_SECONDS]',"61");
  await p.click('dialog [type=submit]');
  assert.equal(requests.includes("configure"),false);

  await p.fill('[name=AUTOSAVE_SECONDS]',"4");
  await p.fill('[name=NOTICE]',"QA only");
  await snap("general");
  p.on("dialog", d=>d.accept());
  await p.click("dialog [type=submit]");
  await p.locator('[data-page=review]:visible').waitFor();
  assert.equal(requests.includes("configure"),false);
  assert.match(await p.locator('[data-page=review]').innerText(),/Sample administrator/);
  await snap("review");
  await p.keyboard.press("Escape");
  await p.locator('[data-page=general]:visible').waitFor();
  await p.click("dialog [type=submit]");
  await p.click("dialog [type=submit]");
  await p.locator("#notice").getByText("Got it").click();
  assert.equal(await p.locator("#as option[value=ADMIN_A]").textContent(),"View as: Sample administrator");
  holdRead=true;
  await p.reload();
  await p.waitForTimeout(300);
  await welcome();
  holdRead=false;releaseRead();
  await notify.waitFor();
  assert.equal(requests.includes("session"),false);
  assert.equal(await p.locator("#notice").isVisible(),false);
  assert.equal(run("settings").fields.AUTOSAVE_SECONDS,"4");
  const saved=run("settings").fields;
  assert.equal(saved.SIM_NAME_ADMIN_A,"Sample administrator");
  assert.equal(saved.SIM_ACCESS_ADMIN_A_RED,"View");
  await p.waitForFunction(()=>document.querySelector("#as option[value=ADMIN_A]").textContent==="View as: Sample administrator");
  for(const role of ["ADMIN_A","ADMIN_H","ADMIN_L","BOSS"]){
    await p.selectOption("#as",role);
    await p.locator("#rolePreview").waitFor();
    if(role==="ADMIN_A")assert.match(await p.innerText("#rolePreview"),/Sample administrator.*RED · View/);
    for(const id of ["panel","audit","add","select"])assert.ok(await p.locator("#"+id).isHidden());
    assert.equal(await p.locator("#grid [data-act=archive]").count(),0);
    await p.keyboard.press("Shift+n");
    assert.equal(await p.locator("dialog[open]").count(),0);
    const saves=requests.filter(x=>x==="save").length;
    await p.selectOption("#simService","RED");
    if(role==="ADMIN_H"){
      await notify.click();
      await p.click("#audit");
      await p.getByText("Simulation",{exact:true}).first().waitFor();
      await p.keyboard.press("Escape");
      await p.locator("dialog[open]").waitFor({state:"hidden"});
    }else if(role==="ADMIN_A"){
      assert.equal(await notify.count(),0);
      assert.ok((await p.locator("#grid tbody").count())>0);
    }
    assert.equal(requests.filter(x=>x==="save").length,saves);
    await p.click("#exitPreview");
    await notify.waitFor();
  }
  await p.click("#audit");
  await p.fill(".audit-tools input","no-such-record-000");
  assert.match(await p.innerText(".audit-tools small"),/^0 of /);
  await p.click(".audit-tools button");
  await p.keyboard.press("Escape");
  await p.locator("dialog[open]").waitFor({state:"hidden"});
  await p.locator("#grid [data-act=more]").first().click({force:true});
  await p.locator('[data-next=request]').waitFor();
  await p.keyboard.press("Escape");
  await p.locator("dialog[open]").waitFor({state:"hidden"});
  assert.equal(saved.PRINT,"0,1,2");
  assert.equal(saved.WEEKLY_DAY,"4");
  assert.equal(saved.DAILY_DISABLED,"TRUE");
  assert.equal(saved.HOLIDAY_EXTRA,"2027-02-19");
  assert.ok(!requests.includes("report"));
  const trash=p.locator("#grid [data-act=archive]").first();
  const beforeReview=await notify.count();
  await notify.click();await notify.click();
  await p.click("#reviewDrafts");
  await p.locator(".draft-list button").first().click();
  await p.waitForFunction(()=>document.querySelectorAll(".draft-list li").length===1);

  await p.click("#dropDrafts");
  await p.locator("#sync").waitFor({state:"hidden"});
  assert.equal(await notify.count(),beforeReview);
  assert.equal(requests.filter(x=>x==="save").length,0);
  const count=await p.locator("#grid [data-act=archive]").count();
  await trash.click();
  assert.equal(await p.locator('[name=reason]').getAttribute("required"),null);
  await p.click("#cancel");
  assert.equal(await p.locator("#grid [data-act=archive]").count(),count);
  await trash.click();
  await p.click("#modal [type=submit]");
  await p.locator(".action-feedback").first().waitFor({state:"attached",timeout:1500});
  assert.equal(await p.locator("#grid [data-act=archive]").count(),count-1);
  await p.click("#island button");
  await p.waitForFunction(n=>document.querySelectorAll("#grid [data-act=archive]").length===n,count);
  assert.equal(await p.locator("#grid [data-act=archive]").count(),count);
  await p.click("#grid [data-act=confirm]");
  await p.click("#island button");
  await p.locator("#sync").waitFor({state:"hidden"});
  await notify.click();
  await p.locator("#island button").click();
  await p.locator("#sync").waitFor({state:"hidden"});
  assert.equal(data._Audit_Log.length,2);
  await notify.click();
  await p.getByText(/All changes saved/).waitFor();
  assert.equal(data._Audit_Log.length,3);
  const reversal=p.waitForResponse(res=>res.url().endsWith("/api")&&
    res.request().postDataJSON().ops?.some(op=>op.type==="reverse"));
  await p.locator("#island button").click();
  assert.equal((await reversal).status(),200);
  await p.locator("#sync").waitFor({state:"hidden"});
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
  await p.reload();
  await p.getByText(/no longer available/).waitFor();
  assert.equal(await p.locator("#welcome a").getAttribute("href"),"/beta/");
  assert.equal(data._Audit_Log.length,6);
  assert.equal(requests.filter(x=>x==="mailCommit").length,1);
  failRead=true;
  await open();
  await p.getByText("Sync failed · Test read unavailable",{exact:true}).waitFor();
  assert.equal(await p.locator("#snapshotPreview,#grid tbody,#welcome .ios-spinner").count(),0);
  assert.ok(await p.getByRole("button",{name:"Log out",exact:true}).first().isVisible());
  failRead=false;
  await p.click("#welcome .primary");
  await notify.waitFor();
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
