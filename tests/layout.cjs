const {chromium}=require('playwright-core'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 const p=await browser.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/')return route.fulfill({body:fs.readFileSync('index.html'),contentType:'text/html'});
  if(path==='/logo.png'||/^\/app\/[\w.-]+$/.test(path))return route.fulfill({path:'.'+path});
  return route.abort();
 });
 await p.goto('http://localhost/?demo');
 p.setDefaultTimeout(3200);
 const arrow=p.locator('#recordsTable .group-toggle-icon').first();
 await arrow.waitFor();
 for (const width of [1366,1920,1280,1101,1100,1024,1010,980,900,768,390]){
  await p.setViewportSize({width,height:width>1400?1080:800});
  for(const colorScheme of ['dark','light']){
   await p.emulateMedia({colorScheme});
   const group=p.locator("#recordsTable tbody:has(.group-parent-row)").first();
   const center=selector=>group.locator(selector).first().evaluate(el=>{
     // Mobile hover can scroll the table horizontally. Measure against its own origin.
     const box=el.getBoundingClientRect();return box.x+box.width/2-el.closest("table").getBoundingClientRect().x;
   });
   await p.mouse.move(1,1);
   const edit=await center(".group-parent-row [data-act=edit]");
   const check=await center("[data-act=confirm]");
   assert.ok(Math.abs(edit-check)<1,JSON.stringify({width,edit,check}));
   await group.locator("[data-act=confirm]").first().hover();
   assert.ok(Math.abs(check-await center("[data-act=confirm]"))<1,"hover shifted Confirm");
   assert.ok(Math.abs(edit-await center(".group-parent-row [data-act=edit]"))<1,"hover shifted Edit");
   await p.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))));
   const m=await p.evaluate(()=>{
    const a=document.querySelector('#recordsTable .group-toggle-icon'),b=a.nextElementSibling.querySelector('b'),range=new Range();range.selectNodeContents(b);
    const r=a.getBoundingClientRect(),t=range.getClientRects()[0],g=document.querySelector('#grid');
    const dates=[...g.querySelectorAll('td.service-date')].filter(el=>el.textContent.trim());
    const actions=[...g.querySelectorAll('.row-actions')].filter(el=>el.children.length>1);
    if(!dates.length||!actions.length)throw Error('Missing date or action coverage');
    for(const el of dates){range.selectNodeContents(el);if(range.getClientRects().length>1)throw Error('Wrapped date')}
    for(const el of actions)if(el.offsetHeight>42)throw Error('Wrapped actions');
    return [Math.round(r.top+r.height/2-t.top-t.height/2),document.documentElement.scrollWidth-innerWidth,g.scrollWidth-g.clientWidth,Math.round(a.closest('tr').offsetHeight)];
   });
   console.log(width,colorScheme,...m);
   assert.ok(Math.abs(m[0])<=4 && m[1]===0);
   if(width>=768) assert.equal(m[2],0);
   if(width===1366&&colorScheme==='dark'&&process.env.SCREEN)await p.screenshot({path:'layout.png',clip:{x:0,y:0,width,height:450}});
  }
 }
 await arrow.click();assert.equal(await arrow.getAttribute('aria-expanded'),'false');
 await arrow.press('Enter');assert.equal(await arrow.getAttribute('aria-expanded'),'true');
 await p.click('#collapse');await p.click('#reset');
 assert.equal(await arrow.getAttribute('aria-expanded'),'true');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
