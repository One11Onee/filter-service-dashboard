const fs=require("fs"),read=p=>fs.readFileSync(p,"utf8");
const api=read("beta-src/gate.mjs");
let main=read("app/main.js").replace('k.startsWith("wf_") || k.startsWith("read:")','k.startsWith("beta-read:")').replaceAll('"read:"','"beta-read:"').replaceAll('"last:"','"beta-last:"').replaceAll('localStorage[k]','localStorage["beta-"+k]');
fs.mkdirSync('.test-build/mount',{recursive:true});
for(const f of fs.readdirSync('app').filter(f=>f.endsWith('.js'))){
 let content=f==='main.js'?main:read('app/'+f);
 content=content.replace('fetch("/api"','fetch("/beta/api"').replaceAll('itsaso-phase2','itsaso-beta-9').replaceAll('./logo.png','/logo.png');
 fs.writeFileSync('.test-build/mount/'+f,content)
}
// Use native modules with an inline import map. All code stays behind the same Access check.
const imports = {};
for (const file of fs.readdirSync("app").filter(f => f.endsWith(".js"))) {
  const source = read(".test-build/mount/" + file)
    .replace(/from "\.\/([\w-]+\.js)"/g, 'from "dashboard/$1"');
  if (/from "\.\//.test(source)) throw Error("Unmapped module " + file);
  imports["dashboard/" + file] = "data:text/javascript;base64," + Buffer.from(source).toString("base64");
}
for (const [name,url] of Object.entries(imports)) {
  const source = Buffer.from(url.split(",")[1],"base64").toString();
  for (const [,dep] of source.matchAll(/from "(dashboard\/[^"]+)"/g))
    if (!imports[dep]) throw Error(name + " missing " + dep);
}
const scripts = '<script type="importmap">'+JSON.stringify({imports})+'</script><script type="module">import "dashboard/main.js";</script>';
const bundle = Object.values(imports).map(url=>Buffer.from(url.split(",")[1],"base64").toString()).join("\n");
const html=read('index.html').replace('./logo.png','/logo.png').replace(/<link rel="stylesheet"[^>]*>/,()=>'<style>'+read("app/style.css")+'</style>').replace(/<script type="module"[^>]*><\/script>/,()=>scripts);
if(/[\w.+-]+@(?!example\.invalid\b)[\w.-]+\.[a-z]{2,}/i.test(html+bundle)||!bundle.includes('/beta/api')||bundle.includes('wf_')||bundle.includes('fetch("/api"'))throw Error('check mount');
fs.writeFileSync(".test-build/mounted.mjs",api+"\n// Generated from phase2-review M3–M6 Beta. The HTML is served only after verification.\nconst html="+JSON.stringify(html)+";\n");
fs.writeFileSync(".test-build/mounted.html",html);console.log(html.length);
