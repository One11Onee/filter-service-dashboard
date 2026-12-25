const fs=require("fs"),esbuild=require("esbuild"),crypto=require("crypto"),read=p=>fs.readFileSync(p,"utf8");
const api=read("beta-src/gate.mjs");
let main=read("app/main.js").replace('k.startsWith("wf_") || k.startsWith("read:")','k.startsWith("beta-read:")').replaceAll('"read:"','"beta-read:"').replaceAll('"last:"','"beta-last:"').replaceAll('localStorage[k]','localStorage["beta-"+k]');
fs.mkdirSync('.test-build/mount',{recursive:true});
for(const f of fs.readdirSync('app').filter(f=>f.endsWith('.js'))){
 let content=f==='main.js'?main:read('app/'+f);
 content=content.replace('fetch("/api"','fetch("/beta/api"').replaceAll('itsaso-phase2','itsaso-beta-9').replaceAll('./logo.png','/logo.png');
 fs.writeFileSync('.test-build/mount/'+f,content)
}
const js=esbuild.buildSync({entryPoints:['.test-build/mount/main.js'],bundle:true,format:"esm",write:false,target:"es2022",minify:true}).outputFiles[0].text;
const html=read('index.html').replaceAll("2.0.0-beta.6","2.0.0-beta.9").replace('./logo.png','/logo.png').replace(/<link rel="stylesheet"[^>]*>/,()=>'<style>'+read("app/style.css")+'</style>').replace(/<script type="module"[^>]*><\/script>/,()=>'<script type="module">'+js.replace(/<\/script/gi,"<\\/script")+'</script>');
if(/[\w.+-]+@(?!example\.invalid\b)[\w.-]+\.[a-z]{2,}/i.test(html)||!html.includes('/beta/api')||html.includes('wf_')||html.includes('fetch("/api"'))throw Error('check mount');
fs.writeFileSync(".test-build/mounted.mjs",api+"\n// Generated from phase2-review M1. The HTML is served only after verification.\nconst html="+JSON.stringify(html)+";\n");
fs.writeFileSync(".test-build/mounted.html",html);console.log(html.length);