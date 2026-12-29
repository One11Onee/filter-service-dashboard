// Run node beta-src/build.cjs first. Route all requests locally, including the backend.
const {chromium}=require("playwright-core"),fs=require("node:fs"),assert=require("node:assert/strict");
(async()=>{
 const {fixture}=await import("./split-fixture.mjs");
 const {run,data,calls}=fixture(true);
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
 try {
  const p=await browser.newPage({viewport:{width:1366,height:768}});
  // Match the GAS fixture's local date. Keep native browser timer scheduling.
  await p.clock.setFixedTime(new Date("2026-12-25T04:00:00Z"));
  p.setDefaultTimeout(13000);
  let offline=false,holdAudit,failAudit=false;
  const auditGate=()=>new Promise(resolve=>holdAudit=resolve);
  const errors=[],requests=[];
  let resume;
  const firstRead=new Promise(resolve=>resume=resolve);
  p.on("pageerror",e=>errors.push(e.message));
  await p.route("**/*",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/beta/")return route.fulfill({body:fs.readFileSync(".test-build/mounted.html"),contentType:"text/html"});
    if(path==="/logo.png")return route.fulfill({path:"logo.png"});
    if(path!=="/beta/api")return route.abort();
    const body=route.request().postDataJSON(), {action,sheet}=body;
    requests.push(action);
    if(action==="read")await firstRead;
    assert.equal(sheet,"TEST");
    if(action==="audit" && holdAudit==="next")await auditGate();
    if(action==="audit" && failAudit)return route.fulfill({status:503,json:{error:"Unavailable"}});
    if(offline && action==="save")return route.abort();
    const result=run(action,body);
    // The fake Sheets writer stores raw serials. Simulate formatted date reads.
    if(action==="save")for(const row of data.Filters){
      if(typeof row[4]==="number")row[4]=new Date((row[4]-25569)*86400000).toISOString().slice(0,10);
    }
    if(process.env.SHOTS && action==="settings"){
      delete result.health["Calendar 2026"];
      delete result.health["Calendar 2027"];
      Object.assign(result.health,{"Customers / Filters":"1281 records · 0 numbering issues",Audit:"8 Phase 2 events",Calendar:"Selangor 2026 · 18 dates",Graph:"Configured · Verify acceptance",Email:"2026-12-27T09:33:39Z · sample_weekly accepted by Graph"});
    }
    if(result.error)return route.fulfill({status:409,json:result});
    const profile=action==="session"?result:result.profile;
    if(profile)Object.assign(profile,{beta:true,service:"TEST",sheets:["TEST","RED","GREEN"]});
    return route.fulfill({json:result});
  });
  const open=()=>p.goto("http://localhost/beta/");
  const notify=p.locator("#recordsTable [data-act=notify]").first();
  await open();
  await p.locator(".welcome-title").waitFor();
  assert.match(await p.innerText(".welcome-title"),/^Welcome/);
  resume();
  await notify.waitFor();
  assert.equal(await p.locator(".welcome-overlay").count(),0);
  assert.equal(await p.innerText("#addNewBtnText"),"Add New");
  await p.waitForFunction(()=>document.querySelector("#panel")&&!document.querySelector("#panel").hidden);
  const click=sel=>p.locator(sel).first().click({timeout:4000});
  const esc=()=>p.keyboard.press("Escape");
  const wait=sel=>p.locator(sel).first().waitFor({timeout:4000});
  const grid="#recordsTable ";
  const submit=()=>click("#modal [type=submit]");
  const saved=()=>p.locator("#sync").waitFor({state:"hidden",timeout:6000});
  const save=async()=>{await click("#sync");await saved()};
  const expanded=async status=>assert.equal(await p.locator(grid+".group-toggle-icon").first().getAttribute("aria-expanded"),String(status));
  await p.emulateMedia({colorScheme:"dark"});
  for(const [label,color] of [["Dark","rgb(2, 6, 23)"],["Light","rgb(255, 255, 255)"],["Auto","rgb(2, 6, 23)"]]){
    await click("#theme");await p.waitForTimeout(450);
    assert.equal(await p.innerText("#themeText"),label);
    assert.equal(await p.locator("#island").evaluate(x=>getComputedStyle(x).backgroundColor),color);
  }
  console.log("Theme & island passed");
  await p.keyboard.press("Control+p");
  await wait("#printCount");
  assert.deepEqual(await p.locator("#modal input:checked").evaluateAll(xs=>xs.map(x=>x.name)),["s0","s1"]);
  await p.locator("#close").press("Shift+Tab");
  assert.ok(await p.evaluate(()=>document.activeElement.closest("dialog")!==null));
  await esc();
  await click("#printQuick");await wait("#printCount");await p.mouse.click(6,6);
  assert.equal(await p.locator("#modal[open]").count(),0);
  await click("#tools summary");
  if(process.env.SHOTS)await p.locator("#tools>div").screenshot({path:".test-build/menu.png",animations:"disabled"});
  assert.equal(await p.locator("#print,#fold").count(),0);
  await click("#filters");await wait("#modal[open]");await esc();
  assert.equal(await p.locator(".controls-left .filter-icon").count(),3);
  assert.ok(await p.locator("#search").evaluate(el=>getComputedStyle(el).backgroundImage.includes("svg")));
  await p.focus("#search");
  await p.keyboard.press("Shift+N");
  assert.equal(await p.inputValue("#search"),"N");
  assert.equal(await p.locator("#modal[open]").count(),0);
  await p.fill("#search","");
  await p.locator("#search").blur();
  await p.keyboard.press("Shift+N");await wait("#modal [name=name]");
  await p.fill("#modal [name=name]","Draft");
  await p.keyboard.press("Shift+N");
  assert.equal(await p.inputValue("#modal [name=name]"),"DraftN");
  await esc();
  await click("#panel");await click("[data-open=general]");
  await p.selectOption("[name=ADD_KEY]","J");
  await p.selectOption("[name=PANEL_KEY]","J");
  assert.ok(await p.isDisabled("#modal [type=submit]"));
  await p.selectOption("[name=PANEL_KEY]","I");
  await p.locator("[name=ADD_ENTER]").click();
  await submit();await wait("[data-page=review]:visible");await submit();
  await p.locator("dialog[open]").waitFor({state:"hidden"});
  assert.equal(requests.includes("configure"),false);
  assert.equal(await p.getAttribute("#add","aria-keyshortcuts"),"Shift+J");
  await p.keyboard.press("Shift+J");await wait("#modal [name=name]");await esc();
  await p.keyboard.press("Shift+I");await click("[data-open=general]");
  assert.equal(await p.inputValue("[name=ADD_KEY]"),"J");
  await click("#restoreKeys");await submit();await submit();
  await p.locator("dialog[open]").waitFor({state:"hidden"});
  assert.equal(await p.getAttribute("#add","aria-keyshortcuts"),"Shift+N Enter");
  assert.equal(requests.includes("configure"),false);
  await click("#statusMultiSelect button");await click("#statusMultiSelect input");await click("#statusMultiSelect input");
  assert.ok(await p.locator("#grid").innerText().then(x=>x.includes("No matching")));
  await esc();await click("#reset");
  assert.ok(await p.evaluate(()=>{
    const k=document.querySelector("#metrics [data-k='2']");
    k.click();
    return k.getAnimations().length>0 && document.getElementById("grid").getAnimations().length>0;
  }));
  await click("#reset");
  console.log("Local shortcut review, collision, reset and filter feedback passed");
  holdAudit="next";
  const sent=p.waitForRequest(req=>req.url().endsWith("/api")&&req.postDataJSON().action==="audit");
  await click("#audit");await sent;
  await wait('.activity-view[aria-busy=true] .ios-spinner');
  await esc();
  await click("#printQuick");await wait("#printCount");
  const reply=p.waitForResponse(res=>res.url().endsWith("/api")&&res.request().postDataJSON().action==="audit");
  holdAudit();holdAudit=null;await reply;
  await wait("#printCount");await esc();
  failAudit=true;await click("#audit");await wait(".activity-view button");
  failAudit=false;await click(".activity-view button");await wait('.activity-view[aria-busy=false] .activity-content p');await esc();
  console.log("Audit feedback, stale response, retry and shortcut checks passed");
  console.log("Print shortcuts, backdrop and focus passed");
  const more=p.locator("#grid [data-act=more]").first();
  await more.focus();await more.press("Enter");await wait(".action-sheet");
  if(process.env.SHOTS)await p.locator("#modal").screenshot({path:".test-build/actions.png",animations:"disabled"});
  assert.equal(await p.locator("#modal h3 svg").count(),0);
  for(const key of ["snooze","date","history","edit","archive","request"])
    assert.equal(await p.locator(".action-sheet [data-next="+key+"] svg").count(),1,key);
  await click("[data-next=snooze]");await wait("[data-day]");
  await click("#modal [data-symbol=back]");await wait(".action-sheet");await esc();
  await click(".group-label b");await expanded(false);
  await click(".group-parent-row [colspan]");await expanded(true);
  await p.locator(".group-toggle-icon").first().press("Space");await expanded(false);
  await click("#reset");await expanded(true);
  await click("[data-act=note]");await expanded(true);await esc();
  await click("[data-act=edit]");await expanded(true);await esc();
  await click("#select");await click("[data-pick]");await expanded(true);
  assert.equal(await p.locator("#bulk [data-bulk]:enabled").count(),3);
  await p.getByRole("button",{name:"Cancel",exact:true}).click();
  await p.evaluate(()=>document.activeElement.blur());await p.keyboard.press("Enter");
  await p.fill("#modal [name=name]","QA Three");await click("#another");await click("#another");
  for(let i=0;i<3;i++){
    await p.locator("#cards [name=item]").nth(i).fill("QA model "+i);
    await p.locator("#cards [name=days]").nth(i).fill(String(90+i*30));
    await p.locator("#cards [name=last]").nth(i).fill("2025-01-01");
  }
  await submit();await save();
  const qa=()=>run("read").rows.filter(x=>x.name==="QA Three");
  assert.equal(qa().length,3);assert.equal(new Set(qa().map(r=>r.cid)).size,1);
  assert.deepEqual(qa().map(x=>x.days).sort((a,b)=>a-b),[90,120,150]);
  await p.fill("#search","QA Three");
  await wait("tbody:has-text('QA Three') [data-act=note]");
  await click("tbody:has-text('QA Three') [data-act=note]");await p.fill("#modal textarea","Shared QA");await submit();await save();
  assert.ok(qa().every(x=>x.remark==="Shared QA"));
  console.log("Keyboard, selection, three filters and shared remark passed");
  await click("#select");await click("[data-pick]");await p.locator("[data-pick]").nth(1).click();
  await p.locator("#bulk").getByText("Confirm",{exact:true}).click();await submit();await save();
  assert.equal(qa().filter(x=>x.last==="2026-12-25").length,2);
  assert.equal(qa().filter(x=>x.last==="2025-01-01").length,1);
  await click("#reset");
  await click("#metrics [data-k='0']");await click("#metrics [data-k='1']");await click("#reset");await click("th[data-sort]");
  await click("#grid .history");await wait("#modal[open]");await esc();
  await click("#select");await click("[data-pick]");
  await p.locator("#bulk").getByText("Snooze",{exact:true}).click();
  await click("[data-day]");await submit();await save();assert.ok(run("read").rows.some(x=>x.snooze));
  console.log("Two-filter confirmation, sort, metrics, history and snooze passed");
  for(let i=1000;i<1425;i++){
    data.Customers.push([i,"Community Management "+i,"Fictional"]);
    for(let j=0;j<3;j++)data.Filters.push([i*3+j,i,"Carbon "+j,true,"2025-01-01",180,"","","Normal",false]);
  }
  await click("#refresh");
  await p.waitForFunction(()=>document.querySelectorAll("#grid tbody").length>=425);
  const total=await p.locator("#grid tbody").count();
  const narrow=async()=>{
    await p.fill("#search","Community Management 1234");
    await p.waitForFunction(()=>document.querySelectorAll("#grid tbody").length===1);
  };
  await narrow();
  const first=await p.evaluate(()=>{
    document.getElementById("reset").click();
    const n=document.querySelectorAll("#grid tbody").length;
    document.querySelector("#metrics [data-k='1']").click();
    return n;
  });
  assert.ok(first>0&&first<total);
  await p.waitForTimeout(400);
  assert.equal(await p.locator("#grid tbody:has-text('Community Management')").count(),0);
  await click("#reset");
  await p.waitForFunction(n=>document.querySelectorAll("#grid tbody").length===n,total);
  await narrow();
  await p.evaluate(()=>{
    document.getElementById("reset").click();
    document.getElementById("collapse").click();
  });
  assert.equal(await p.locator("#grid tbody").count(),total);
  assert.equal(await p.locator("#grid .group-toggle-icon[aria-expanded=true]").count(),0);
  console.log("Large reset, interrupted KPI and immediate collapse passed",total);
  await p.addInitScript(()=>{
    const observer=new MutationObserver(()=>{
      const grid=document.getElementById("recordsTable");
      if(!grid?.tBodies.length)return;
      window.initialGroups=grid.tBodies.length;
      observer.disconnect();
    });
    observer.observe(document,{childList:true,subtree:true});
  });
  await p.reload();
  await p.waitForFunction(()=>window.initialGroups);
  assert.equal(await p.evaluate(()=>window.initialGroups),24);
  await p.waitForFunction(n=>document.querySelectorAll("#grid tbody").length===n,total);
  console.log("Warm first view and complete table verified",total);
  assert.deepEqual(errors,[]);
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
