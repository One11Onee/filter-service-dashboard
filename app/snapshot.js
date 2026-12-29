import { cache,esc } from "./store.js";
import { cacheResult } from "./performance.js";
// Only the initial IT-authorized TEST navigation may show the last five minutes.
// Never restore actions, other services, role previews or permissions from IndexedDB.
export async function showSnapshot(active){
  const who=document.querySelector('meta[name="verified-it"]')?.content;
  const age=Date.now()-Number(localStorage.getItem("beta-has:TEST"));
  if(!who || !Number.isFinite(age) || age<0 || age>300000){
    cacheResult("Fresh read");return;
  }
  const start=performance.now();
  const data=await cache("snapshot:"+decodeURIComponent(who)+":IT:TEST");
  if(!active())return;
  if(!Array.isArray(data)||!data.length){cacheResult("Miss",start);return}
  cacheResult("Hit",start);
  const section=document.createElement("section");
  section.id="snapshotPreview";
  section.className="card";
  section.innerHTML='<table><caption>TEST · Recent snapshot · Read only</caption><tbody>'+
    data.filter(r=>!r.archived).slice(0,20).map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(r.item)+'</td><td>'+esc(r.last)+'</td></tr>').join("")+
    '</tbody></table>';
  document.getElementById("welcome").after(section);
  setTimeout(()=>section.remove(),15000);
}
