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
 for (const width of [1366,1920,1280,1100,1024,768,390]){
  await p.setViewportSize({width,height:width>1400?1080:800});
  for(const colorScheme of ['dark','light']){
   await p.emulateMedia({colorScheme});
   await p.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))));
   const m=await p.evaluate(()=>{
    const a=document.querySelector('#recordsTable .group-toggle-icon'),b=a.nextElementSibling.querySelector('b'),range=new Range();range.selectNodeContents(b);
    const r=a.getBoundingClientRect(),t=range.getClientRects()[0],g=document.querySelector('#grid');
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
