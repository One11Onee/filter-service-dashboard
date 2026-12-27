// This tab and service only. Keep bounded timing counters, never request data.
let stats;
export function startSession(){
  stats={start:performance.now(),calls:0,failed:0,cache:"Not checked",actions:new Map()};
}
startSession();
const elapsed=t=>Math.max(0,performance.now()-t);
const duration=n=>!Number.isFinite(n)?"—":n>=1000?(n/1000).toFixed(2)+" s":Math.round(n)+" ms";
export function startRequest(action){
  const s=stats, start=performance.now();
  s.calls++;
  return (ok,header,meta)=>{
    if(s!==stats)return;
    if(!ok)s.failed++;
    const rec={total:elapsed(start),ok};
    for(const [,k,v] of (header||"").matchAll(/\b(google|gas|lock);dur=(\d+)/g))rec[k]=Number(v);
    if(meta){
      rec.missing=!Number.isSafeInteger(meta.gas);
      for(const key of ["google","gas","lock"])
        if(Number.isSafeInteger(meta[key]) && meta[key]>=0)rec[key]=meta[key];
    }
    s.actions.set(action,rec);
  };
}
export function cacheResult(label,start){
  stats.cache=label;
  if(start!==undefined)stats.lookup=elapsed(start);
}
export function renderTime(start,kind){
  const s=stats;
  s.render=elapsed(start);
  if(kind==="filter")s.filter=s.render;
  if(kind==="first"&&!s.scheduled){
    s.scheduled=true;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{s.first=elapsed(s.start)}));
  }
}
const labels={read:"Sync",save:"Save",session:"Session · incl. Google",settings:"IT settings",audit:"Audit",configure:"Update settings",history:"History",report:"Report",mailView:"Email preview",mailCommit:"Email action"};
export function performanceView(){
  const s=stats, sync=s.actions.get("read"), save=s.actions.get("save");
  const card=(label,value)=>'<div><small>'+label+'</small><strong>'+value+'</strong></div>';
  const hero='<div class="perf-hero">'+card("First view",duration(s.first))+card("API calls",s.calls)+card("Failed",s.failed)+'</div>';
  const line=(label,value)=>'<div class="ip-line"><span>'+label+'</span><strong>'+value+'</strong></div>';
  const section=(title,body)=>'<section class="ip-block"><h4>'+title+'</h4><div class="ip-list">'+body+'</div></section>';
  const timing=(title,r)=>section(title,r?
    line(r.ok?"Round trip":"Failed request",duration(r.total))+
    line("Google round trip",duration(r.google))+line("GAS execution",duration(r.gas))+
    line("Lock wait",duration(r.lock))+(r.missing?line("GAS timing","Not returned by TEST"):""):line("No request yet","—"));
  const rest=Array.from(s.actions,([k,r])=>k==="read"||k==="save"?"":line(labels[k]||"Request",(r.ok?"":"Failed · ")+duration(r.total))).join("");
  return hero+section("Dashboard",line("Local snapshot",s.cache)+line("Cache lookup",duration(s.lookup))+
    line("Last render · JS",duration(s.render))+line("Last filter · JS",duration(s.filter)))+
    timing("Latest sync",sync)+timing("Latest save",save)+(rest?section("Other requests",rest):"")+
    '<p class="ip-note">Current service since opening. Timings overlap. A dash means no measurement.</p>';
}
