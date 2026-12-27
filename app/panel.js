import { esc as e, $, localDay } from "./store.js";
import { dialog, input, table, toast } from "./ui.js";
import { performanceView } from "./performance.js";
import { daily, weekly } from "./mail-preview.js";
import D from "./domain.js";
import { readKeys, saveKeys, keyControls, keyNames, resetKeys, shortcutLabel } from "./shortcuts.js";
const names = {
  ...keyNames,
  AUTOSAVE_SECONDS: "Autosave delay (1–60 seconds)",
  MODE: "Service mode",
  NOTICE: "Notice",
  NOTICE_START: "Show from",
  NOTICE_END: "Show through",
  HIGHLIGHT: "Highlight after days (0 = off)",
  TO_EMAIL: "Daily recipients",
  CC_EMAILS: "Copy to",
  SHEET_LABEL: "Service name",
  PRINT: "Default print filters",
  MAIL_TEST: "Redirect scheduled mail to test inbox",
  TEST_RECIPIENT: "Test inbox",
  ENABLE_MS_GRAPH: "Use Microsoft Graph first",
  WEEKLY_ENABLED: "Send weekly report",
  WEEKLY_TO: "Weekly recipients (defaults to Boss)",
  WEEKLY_DAY: "Report day",
  DAILY_DISABLED: "Pause daily emails",
  HOLIDAY_EXTRA: "Additional days off",
  WORK_EXTRA: "Additional workdays",
  OPTIONS_CYCLES: "Replacement cycles (days)",
  OPTIONS_RED_FILTER: "Filter models and cycles",
  OPTIONS_GREEN_PLAN: "Green plans",
};
import { closeAnimated } from "./transitions.js";
import { glyph as ic } from "./icons.js";
import { disclosure, setExpanded, pageMotion, reveal } from "./motion.js";

let snapshot,pending,generation=0;
function clearSettings(){generation++;snapshot=pending=null}
function warmSettings(request){
  if(pending)return pending;
  if(snapshot && Date.now()-snapshot.at<60000)return Promise.resolve(snapshot.data);
  const gen=generation;
  pending=Promise.resolve().then(()=>request("settings")).then(data=>{
    if(gen!==generation)throw Error("Session changed");
    if(!data?.fields||!data.health)throw Error("Settings unavailable");
    snapshot={at:Date.now(),data};
    return data;
  }).finally(()=>{if(gen===generation)pending=null});
  return pending;
}
const csv=v=>String(v||"").split(",").map(x=>x.trim()).filter(Boolean);
const num=v=>v==null?"—":Number(v).toLocaleString("en-US");
const myt=v=>String(v??"").replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g,x=>
  new Date(x).toLocaleString("en-GB",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kuala_Lumpur"})+" MYT");

const btn=(a,label,c="")=>`<button type="button" class="${c}" ${a}>${label}</button>`;
const info=(label,val)=>`<div class="ip-line"><span>${e(label)}</span><strong>${e(val)}</strong></div>`;
const block=(title,body)=>body?`<section class="ip-block"><h4>${e(title)}</h4><div class="ip-list">${body}</div></section>`:"";
const note=t=>`<p class="ip-note">${e(t)}</p>`;
const statuses=["Replacement required","Pending notification","Normal","Archived"];
const days=["Mon","Tue","Wed","Thu","Fri","Sat"];
function control(k,v){
  const bare=k.replace(/^SIM_/,"");
  const label=names[k]||(/^NAME/.test(bare)?"Display name":/^ROLE/.test(bare)?"Email":bare.split("_").pop());
  if(["WEEKLY_ENABLED","DAILY_DISABLED","ENABLE_MS_GRAPH","MAIL_TEST"].includes(k))
    return `<label class="ip-line"><span>${e(label)}</span><input type="checkbox" role="switch" name="${k}" ${v==="TRUE"?"checked":""}></label>`;
  if(k==="PRINT")return statuses.map((s,i)=>`<label class="ip-line ip-print"><i style="background:${["#fa5353","#ffa31a","#28bf70","#8794ab"][i]}"></i>${s}<input type="checkbox" name="print${i}" ${csv(v).includes(String(i))?"checked":""}></label>`).join("");
  if(k==="MODE"||bare.startsWith("ACCESS_")||k==="WEEKLY_DAY"){
    const vals=k==="MODE"?["Normal","Read Only","Maintenance"]:k==="WEEKLY_DAY"?days:["None","View","Edit"];
    return `<div class="ip-field">${e(label)}<div role="group" aria-label="${e(label)}" class="ip-seg" style="--n:${vals.length};--idx:${Math.max(0,k==="WEEKLY_DAY"?Number(v)-1:vals.indexOf(v))}"><i aria-hidden="true"></i>${vals.map((text,i)=>{
      const key=k==="WEEKLY_DAY"?String(i+1):text;
      return `<label><input type="radio" name="${k}" value="${key}" ${key===v?"checked":""}><span>${text}</span></label>`;
    }).join("")}</div></div>`;
  }
  if(["HOLIDAY_EXTRA","WORK_EXTRA"].includes(k))
    return `<div class="ip-field" data-calendar="${k}"><b>${label}</b><input type="hidden" name="${k}" value="${e(v)}"><div class="ip-chips"></div><div class="ip-add"><input type="date" aria-label="${label} date">${btn('data-adddate=""',ic("add")+"Add")}</div></div>`;
  if(k==="OPTIONS_RED_FILTER")return `<div class="ip-field"><div id="modelsEdit"></div>${btn('id="newModel"',ic("add")+"Add filter")}</div>`;
  const max=k==="HIGHLIGHT"?36500:k==="AUTOSAVE_SECONDS"?60:0;
  return `<div class="ip-field">${input(k,label,v,max?"number":k.startsWith("NOTICE_")?"date":"text",max?`required min="${max===60?1:0}" max="${max}"`:"")}</div>`;
}
export {clearSettings,warmSettings};
// Same TEST identity and service as the settings request. Never persist audit data.
export function recentAudit(){
  if(!snapshot||Date.now()-snapshot.at>=60000)return null;
  const {events,health}=snapshot.data;
  return Array.isArray(events)&&events.length&&/^\d+/.test(health.Audit||"")?events.slice(-300).reverse():null;
}
export async function panel(request,refresh,code,beta=false,sessionHealth={},identity=""){

  const sample=code==="Sample", locked=code==="TEST"&&!beta;
  if(beta && code!=="TEST")return;
  const d=$("modal");
  dialog("IT Panel",`<div id="ip" class="ip"><div class="ip-skeleton" role="status" aria-label="Syncing settings"><i></i><i></i><i></i></div></div>`);
  const root=$("ip"),form=root.closest("form"),gen=generation;
  const alive=()=>d.open && root.isConnected && gen===generation;
  const close=()=>closeAnimated(d);
  const title=form.querySelector("h3");
  const heading=ic("panel")+` IT Panel <small>${e(code)}</small>`;
  title.innerHTML=heading;
  let data;
  try{ data=await warmSettings(request); }
  catch(err){
    if(!alive())return;
    root.innerHTML=note(err.message)+btn('id="ipRetry"',"Retry");
    $("ipRetry").onclick=()=>panel(request,refresh,code,beta,sessionHealth,identity);
    return;
  }
  if(!alive())return;
  const {fields,health,issues=[],events=[],invalidRows=[]}=data;
  const h={...health,...sessionHealth};
  const metric=(k,re)=>String(h[k]||"").match(re)?.[1];
  const mode=fields.MODE||"Normal";
  const warning=Object.entries(h).find(([,x])=>/^(Check |Failed|No verified|Unavailable|Missing TEST)|Check delivery/.test(x));
  const attention=!!(issues.length||invalidRows.length||warning);
  const headline=issues.length||invalidRows.length?"Check filter records":warning?"Review "+warning[0].toLowerCase():mode!=="Normal"?mode:sample?"Sample data":"Service health";
  const sections=[],groups=new Map();
  function page(group,key,label,symbol,color,summary,body,terms=""){
    if(!body)return;
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push(btn(`data-open="${key}" data-terms="${e([label,terms].join(" ").toLowerCase())}"`,
      `<i style="background:${color}">${ic(symbol)}</i><span>${label}</span><small id="hint-${key}">${e(summary)}</small>${ic("back")}`,"ip-row"));
    sections.push(`<div data-page="${key}" data-title="${e(label)}" hidden>${body}</div>`);
  }
  const pick=(...keys)=>keys.filter(k=>k in fields).map(k=>control(k,fields[k])).join("");
  const a="Notifications & automation",b="Workspace & operations",c="System & diagnostics";
  const address=beta?identity:sample?"Not connected":fields.TO_EMAIL;
  const canSend=!locked&&!sample&&(!beta||data.testDelivery)&&mode==="Normal";
  const mailInfo=info("Mode",beta?(data.testDelivery?"Manual · IT only":"Disabled"):sample?"Preview only":"Configured service")+
    info("Recipient",address||"Not set")+(beta?info("Route","Microsoft Graph → Google")+info("Graph",String(h.Graph||"Not connected").split(" · ")[0])+info("Last result",myt(h.Email)):"");
  const send=(id,type)=>canSend?btn(`id="${id}"`,ic("mail")+`Send ${beta?"TEST":"test"} ${type}`,"ip-send"):"";
  const preview=(label,html,id,kind)=>block(label,`<details><summary>Preview sample</summary><div data-preview="${kind}"></div></details>`+send(id,kind));
  page(a,"mail","Email Settings","mail","#167aff",beta?"IT only":sample?"Sample":"Delivery",
    block("Reminders",pick("DAILY_DISABLED","WEEKLY_ENABLED","WEEKLY_DAY","WEEKLY_TO"))+
    (beta?note("TEST stores these preferences. Only manual sends are enabled."):"")+
    block("Delivery",mailInfo+pick("TO_EMAIL","CC_EMAILS","ENABLE_MS_GRAPH","TEST_RECIPIENT","MAIL_TEST"))+
    (beta?note("Manual sends use TEST records. Daily links open the protected dashboard."):"")+
    preview("Daily reminder",daily,"sample","daily")+preview("Weekly report",weekly,"week","weekly"),"graph recipients send preview inbox weekly report day schedule daily pause boss reminders");
  const keys=readKeys(identity,beta);
  const keyBlock=block("Keyboard shortcuts · This browser",keyControls(keys));
  page(b,"general","General","panel","#737f93","",block("Saving & follow-up",pick("AUTOSAVE_SECONDS","HIGHLIGHT","SHEET_LABEL"))+keyBlock+block("Announcement",pick("NOTICE","NOTICE_START","NOTICE_END"))+block("Availability",pick("MODE")),"shortcut keyboard keys enter add new notice autosave announcement highlight mode maintenance delay");
  page(b,"calendar","Working calendar","date","#f45159","Selangor",fields.HOLIDAY_EXTRA!==undefined?
    block("Working week",info("Monday – Friday","Full day")+info("Saturday","Morning")+info("Public holidays",h.Calendar||"Not verified"))+
    block("Exceptions",pick("HOLIDAY_EXTRA","WORK_EXTRA"))+`<details class="ip-raw"><summary>View CSV</summary><div><pre id="ipCSV"></pre></div></details>`:"","holiday workday saturday");
  page(b,"print","Print defaults","print","#008f83","",block("Include in printouts",pick("PRINT")),"pending replacement archived");
  page(b,"filters","Filter options","filter","#f18b18","",block("Cycles",pick("OPTIONS_CYCLES","OPTIONS_GREEN_PLAN"))+block("Models & days",pick("OPTIONS_RED_FILTER")),"models cycles");
  const roles=["IT","ADMIN_A","ADMIN_H","ADMIN_L","BOSS"];
  const accounts=roles.map(role=>{
    const keys=Object.keys(fields).filter(k=>["NAME_"+role,"ROLE_"+role,"ACCESS_"+role+"_RED","ACCESS_"+role+"_GREEN"].includes(k.replace(/^SIM_/,"")));
    if(!keys.length)return "";
    const id=role.replaceAll("_"," ");
    return `<details class="ip-person" data-role="${role}"><summary><b>${role==="IT"?"IT":role==="BOSS"?"B":role.at(-1)}</b><span>${id}<small></small></span><em></em>${ic("back")}</summary><div>${pick(...keys)}</div></details>`;
  }).join("");
  const people=block("Team",accounts);
  page(b,"people","Users & permissions","users","#3679e5",beta?"Simulation":"",people?(beta?note("Simulated permissions · Only IT can sign in to TEST."):"")+people:"","admin access roles name");
  if(!sample)page(c,"performance","Performance","health","#16867f","This session",'<div id="perfView"></div>',"cache speed time gas sync save requests latency");
  page(c,"usage","Usage","usage","#6159d8","",`<div class="ip-field"><label>Period<select id="period">${[7,30,90].map(n=>`<option value="${n}" ${n===30?"selected":""}>Last ${n} days</option>`).join("")}</select></label></div><div id="usage"></div>`,"activity statistics");
  page(c,"audit","Recent audit","history","#16a36c",num(events.length),events.length?table(["Time (MY)","Filter ID","Action","By","Source"],events.slice(-20).reverse().map(x=>[myt(x.time),x.id,x.type,x.actor,x.source])):note("No recorded events."),"log changes");
  page(c,"about","Data & version","archive","#74829a","v"+document.querySelector('meta[name=version]').content.split("-").pop(),
    block("System",info("Environment",code)+info("Dashboard",document.querySelector('meta[name=version]').content))+
    (beta||sample?block("Offline workflow",info("Customers","Edit name and remark once.")+info("Filters","Keep IDs intact when updating dates or cycles.")+info("Reconnect","Finish pending saves, sync, then check values.")):""),"backup sheets developer");
  const healthPage=(sample?"":block("Diagnostics",btn('data-open="performance"',ic("health")+"<span>Performance</span><small>This session</small>"+ic("back"),"ip-row")))+block("Services",Object.entries(h).map(([key,value])=>info(key,myt(value))).join(""))+
    (invalidRows.length?note("Check row numbers "+invalidRows.join(", ")):"")+(issues.length?note("Check filters "+issues.join(", ")):"");
  const metrics=[[metric("Customers / Filters",/^(\d+)/)??metric("Sheet 1",/^(\d+)/),"Filters"],[metric("Audit",/^(\d+)/)??events.length,"Audit events"],[metric("Calendar",/(\d+) dates/),"Holidays"]];
  const hero=btn('data-open="health"',`<span class="ip-top"><i class="ip-pulse" data-warn="${!!attention||mode!=="Normal"}">${ic("health")}</i><span><b>${e(headline)}</b><small>${e((h["Last sync"]||"").replace(/^OK · /,"Synced ").split(" MYT")[0]||"View diagnostics")}</small></span>${ic("back")}</span><span class="ip-stats">${metrics.map(([n,k])=>`<span><b>${num(n)}</b>${k}</span>`).join("")}</span>`,"ip-hero");
  const home=hero+`<input id="ipSearch" type="search" placeholder="Search settings" aria-label="Search settings">`+
    [...groups].map(([group,items])=>block(group,items.join(""))).join("")+
    '<p id="ipEmpty" hidden>No matching settings</p>';
  root.innerHTML=`<div class="ip-scroll"><div data-page="root">${home}</div><div data-page="health" data-title="Service health" hidden>${healthPage}</div>${sections.join("")}<div data-page="review" data-title="Review changes" hidden></div></div><footer hidden><span role="status" id="ipStatus"></span>${locked?"":'<button type="submit" class="primary" disabled>'+ic("done")+(sample?"Apply to Sample":"Save settings")+"</button>"}</footer>`;

  const sc=root.querySelector(".ip-scroll"),save=form.querySelector("[type=submit]"),alert=form.querySelector('[role=alert]');
  root.insertBefore(alert,root.lastElementChild);
  const status=$("ipStatus");
  title.insertAdjacentHTML("beforebegin",btn('id="ipBack" aria-label="Back" hidden',ic("back")));
  let perfOrigin="root";
  let current="root",pos=0,last,busy=false,dirty=false,origin="root",reviewPos=0;
  const review=sc.querySelector('[data-page="review"]');
  const labelFor=k=>{
    const role=roles.find(r=>k.endsWith("_"+r)||k.includes("_"+r+"_"));
    return names[k] || (role?role.replaceAll("_"," ")+" · "+(k.includes("ACCESS_")?k.split("_").pop():k.includes("NAME_")?"Name":"Email"):k);
  };
  const pretty=(k,v)=>k==="ADD_KEY"||k==="PANEL_KEY"?shortcutLabel(v):k==="PRINT"?csv(v).map(i=>statuses[i]).join(", "):
    k==="WEEKLY_DAY"?days[+v-1]||"—":v==="TRUE"?"On":v==="FALSE"?"Off":v||"—";
  function renderReview(patch){
    review.innerHTML=block("Before and after",Object.entries(patch).map(([k,v])=>
      `<div class="ip-delta"><b>${e(labelFor(k))}</b><del>${e(pretty(k,baseline[k]))}</del><strong>${e(pretty(k,v))}</strong></div>`).join(""));
  }
  for(const wrap of sc.querySelectorAll("[data-preview]")){
    wrap.previousElementSibling.addEventListener("click",()=>{
      if(wrap.firstChild)return;
      const frame=document.createElement("iframe");
      frame.className="mail-preview";frame.title=wrap.dataset.preview+" sample";frame.setAttribute("sandbox","");
      frame.srcdoc=wrap.dataset.preview==="daily"?daily:weekly;wrap.append(frame);
    });
  }
  sc.querySelectorAll("details").forEach(el=>{
    if(!el.matches(".ip-person"))el.querySelector("summary").insertAdjacentHTML("beforeend",ic("back"));
    disclosure(el);
  });
  for(const seg of sc.querySelectorAll(".ip-seg")){
    const radios=[...seg.querySelectorAll("input")];
    let drag;
    const index=ev=>Math.max(0,Math.min(radios.length-1,Math.floor((ev.clientX-drag.left)*radios.length/drag.width)));
    seg.onpointerdown=ev=>{
      if(ev.button||!ev.isPrimary||radios[0].disabled)return;
      drag={...seg.getBoundingClientRect().toJSON(),x0:ev.clientX,id:ev.pointerId};
    };
    seg.onpointermove=ev=>{
      if(drag?.id!==ev.pointerId||(!drag.active&&Math.abs(ev.clientX-drag.x0)<5))return;
      if(!drag.active){drag.active=true;seg.setPointerCapture(ev.pointerId)}
      seg.style.setProperty("--idx",index(ev));
    };
    seg.onpointerup=ev=>{
      if(drag?.id!==ev.pointerId)return;
      if(drag.active){const radio=radios[index(ev)];radio.focus({preventScroll:true});radio.click()}
      drag=null;
    };
    seg.onpointercancel=()=>{drag=null;seg.style.setProperty("--idx",Math.max(0,radios.findIndex(r=>r.checked)))};
    seg.onchange=ev=>seg.style.setProperty("--idx",radios.indexOf(ev.target));
  }
  const go=(key,trigger)=>{
    if(current===key)return;
    if(key==="performance"){
      perfOrigin=current;
      $("perfView").innerHTML=performanceView();
    }
    const leaving=current==="review",back=key==="root";
    if(key==="review"){origin=current;reviewPos=sc.scrollTop}
    if(save)save.innerHTML=key==="review"?ic("done")+(sample?"Apply":"Save settings"):"Review changes";
    if(current==="root"&&key!=="review"){pos=sc.scrollTop;last=trigger}
    current=key;
    for(const el of sc.querySelectorAll("[data-page]"))el.hidden=el.dataset.page!==key;
    const page=sc.querySelector(`[data-page="${key}"]`);
    title.innerHTML=back?heading:e(page.dataset.title);
    $("ipBack").hidden=back;
    sc.scrollTop=leaving?reviewPos:back?pos:0;
    pageMotion(page,back||leaving||key==="health"&&!trigger);
    (back?last:$("ipBack"))?.focus({preventScroll:true});
  };
  const backPage=()=>go(current==="review"?origin:current==="performance"?perfOrigin:"root");
  $("ipBack").onclick=backPage;
  let start;
  sc.addEventListener("touchstart",ev=>{const t=ev.touches[0];start=t.clientX-sc.getBoundingClientRect().left<32?[t.clientX,t.clientY]:null},{passive:true});
  sc.addEventListener("touchend",ev=>{const t=ev.changedTouches[0];if(start&&t.clientX-start[0]>65&&Math.abs(t.clientY-start[1])<36)backPage();start=null},{passive:true});
  for(const el of sc.querySelectorAll("[data-open]"))el.onclick=()=>go(el.dataset.open,el);
  $("ipSearch").oninput=ev=>{
    const q=ev.target.value.toLowerCase().trim();
    const home=sc.firstElementChild;
    for(const row of home.querySelectorAll(".ip-row,.ip-line"))row.hidden=!((row.dataset.terms||row.textContent).toLowerCase().includes(q));
    for(const section of home.querySelectorAll("section"))section.hidden=!section.querySelector(".ip-list > :not([hidden])");
    home.querySelector(".ip-hero").hidden=!!q&&!"health service diagnostics sync".includes(q);
    home.querySelectorAll(".ip-note").forEach(el=>el.hidden=!!q);
    $("ipEmpty").hidden=!!home.querySelector("section:not([hidden]),.ip-hero:not([hidden])");
  };
  const model=(name="",days=180)=>$("modelsEdit").insertAdjacentHTML("beforeend",`<div class="ip-add">${input("model","Model",name,"text",'required pattern="[^,:]+"')}${input("cycle","Days",days,"number","min=1 required")}${btn('data-drop aria-label="Remove filter"',ic("remove"))}</div>`);
  if($("newModel")){
    csv(fields.OPTIONS_RED_FILTER).forEach(v=>model(...v.split(":")));
    $("newModel").onclick=()=>{model();$("modelsEdit").lastElementChild.querySelector("input").focus();update()};
    $("modelsEdit").onclick=ev=>{const drop=ev.target.closest("[data-drop]");if(drop){drop.parentElement.remove();update()}};
  }
  for(const group of sc.querySelectorAll("[data-calendar]")){
    const hidden=group.querySelector("[type=hidden]"),date=group.querySelector("[type=date]"),list=group.querySelector(".ip-chips");
    function chips(){
      list.innerHTML=csv(hidden.value).map(v=>btn(`data-remove="${e(v)}" aria-label="Remove ${e(v)}"`,e(v)+ic("close"))).join("");
      $("ipCSV").textContent=["HOLIDAY_EXTRA","WORK_EXTRA"].map(k=>k+"\n"+(form.elements[k]?.value||"—")).join("\n\n");
    }
    chips();
    list.onclick=ev=>{const item=ev.target.closest("[data-remove]");if(item){hidden.value=csv(hidden.value).filter(x=>x!==item.dataset.remove).join(",");chips();update()}};
    group.querySelector("[data-adddate]").onclick=()=>{
      if(!date.value){date.focus();return}
      const other=form.elements[hidden.name==="HOLIDAY_EXTRA"?"WORK_EXTRA":"HOLIDAY_EXTRA"];
      if(csv(other?.value).includes(date.value)){alert.textContent="Remove this date from the other list first.";return}
      hidden.value=[...new Set([...csv(hidden.value),date.value])].sort().join(",");
      date.value="";chips();update();
    };
  }
  const values=()=>{
    const f=new FormData(form),out={};
    for(const k of Object.keys(fields)){
      let val=f.get(k);
      if(form.elements[k]?.type==="checkbox")val=val===null?"FALSE":"TRUE";
      if(k==="PRINT")val=statuses.map((_,i)=>i).filter(i=>f.has("print"+i)).join(",");
      if(k==="OPTIONS_RED_FILTER")val=f.getAll("model").map((v,i)=>v.trim()+":"+f.getAll("cycle")[i]).join(",");
      if(val!==null)out[k]=val;
    }
    for(const k of Object.keys(keyNames))out[k]=k==="ADD_ENTER"?(f.has(k)?"TRUE":"FALSE"):f.get(k);
    return out;
  };
  const baseline=values();
  function diff(){
    return Object.fromEntries(Object.entries(values()).filter(([k,v])=>v!==baseline[k]));
  }
  const hint=(key,s)=>{if($("hint-"+key))$("hint-"+key).textContent=s};
  function update(){
    if(busy)return;
    alert.textContent="";
    const v=values(),n=Object.keys(v).filter(k=>v[k]!==baseline[k]).length;
    dirty=n>0;
    root.toggleAttribute("data-unsaved",dirty);
    status.textContent=locked?"Read only":dirty?`${n} unsaved change${n===1?"":"s"}`:"";
    status.classList.toggle("dirty",dirty);
    const conflict=v.ADD_KEY && v.ADD_KEY===v.PANEL_KEY;
    if(conflict)alert.textContent="Choose different shortcuts for Add New and IT Panel.";
    if(save)save.disabled=!dirty||!!conflict;
    $("restoreKeys").disabled=locked||(v.ADD_KEY==="N"&&!v.PANEL_KEY&&v.ADD_ENTER==="TRUE");
    const footer=root.querySelector("footer");
    const showBar=dirty||locked;
    if(showBar!==footer.hasAttribute("data-visible")){
      footer.toggleAttribute("data-visible",showBar);
      footer.hidden=false;
      reveal(footer,showBar,"bar",()=>footer.hidden=!showBar);
    }else if(!showBar&&!footer.getAnimations().length)footer.hidden=true;
    sc.querySelectorAll(".ip-send").forEach(x=>{x.disabled=dirty;x.title=dirty?"Save changes first":""});
    hint("print",csv(v.PRINT).length+" selected");
    hint("general",v.MODE==="Normal"?v.AUTOSAVE_SECONDS+" s":v.MODE);
    const count=csv(v.OPTIONS_RED_FILTER).length;
    hint("filters",count?num(count)+(count===1?" model":" models"):"Default");
    hint("mail",[v.DAILY_DISABLED==="TRUE"?"Paused":"Daily",v.WEEKLY_ENABLED==="TRUE"?days[Number(v.WEEKLY_DAY)-1]:null].filter(Boolean).join(" · "));
    for(const person of sc.querySelectorAll(".ip-person")){
      const role=person.dataset.role,prefix=beta&&role!=="IT"?"SIM_":"";
      const read=k=>v[prefix+k]||"";
      person.querySelector("small").textContent=read("NAME_"+role)||read("ROLE_"+role)||"";
      person.querySelector("em").textContent=role==="IT"?"Owner":["RED","GREEN"].map(s=>s+"  "+(read("ACCESS_"+role+"_"+s)||"None")).join("\n");
    }
    hint("usage",$("period").value+" days");
  }
  const dismiss=()=>{if(!busy&&(!dirty||confirm("Discard unsaved changes?")))close()};
  $("close").onclick=dismiss;
  d.oncancel=ev=>{ev.preventDefault();if(current!=="root")backPage();else dismiss()};
  d.onclick=ev=>{if(ev.target===d)dismiss()};
  $("restoreKeys").onclick=()=>{resetKeys(form);update()};
  form.oninput=update;
  form.onchange=ev=>{if(!ev.target.matches("input"))update()};
  form.onkeydown=ev=>{
    if(ev.key==="Enter"&&ev.target.matches("input")){
      ev.preventDefault();
      ev.target.closest("[data-calendar]")?.querySelector("[data-adddate]").click();
    }
  };
  form.noValidate=true;
  form.onsubmit=async ev=>{
    ev.preventDefault();
    if(!dirty||busy||locked||save.disabled)return;
    if(gen!==generation){alert.textContent="Session changed. Reopen settings.";return}
    const loose=sc.querySelectorAll("[data-calendar] input[type=date]");
    for(const date of loose)if(date.value){
      go("calendar");alert.textContent="Add the selected date or clear it before saving.";date.focus();return;
    }
    const invalid=form.querySelector("input:invalid");
    if(invalid?.closest(".ip-person"))setExpanded(invalid.closest(".ip-person"),true);
    if(invalid){go(invalid.closest("[data-page]").dataset.page);invalid.reportValidity();return}
    const changes=diff(),nextKeys={...keys},patch={};
    let keysChanged=false;
    for(const [k,v] of Object.entries(changes)){
      if(Object.hasOwn(keyNames,k)){nextKeys[k]=v;keysChanged=true}
      else patch[k]=v;
    }
    const base=Object.fromEntries(Object.keys(patch).map(k=>[k,fields[k]]));
    let written=false;
    try{
      if("PRINT" in fields && "AUTOSAVE_SECONDS" in fields)D.validateSettings({...fields,...patch});
      if(patch.OPTIONS_CYCLES&&!csv(patch.OPTIONS_CYCLES).every(n=>/^\d+$/.test(n)&&+n>0&&+n<=36500))throw Error("Enter cycles in days, separated by commas.");
      if(Object.entries(patch).some(([k,v])=>/^(SIM_ROLE_|ROLE_|TO_EMAIL|CC_EMAILS|WEEKLY_TO|TEST_RECIPIENT)/.test(k)&&csv(v).some(s=>!/^\S+@[^@\s]+\.[^@\s]+$/.test(s))))throw Error("Check the email addresses.");
      if(current!=="review"){
        renderReview(changes);go("review");
        // Prevent the second click of a double-click from committing unseen changes.
        save.disabled=true;
        setTimeout(()=>{if(alive()&&!busy)save.disabled=!dirty},350);
        return;
      }
      if(patch.MODE&&patch.MODE!=="Normal"&&!confirm("Switch to "+patch.MODE+"?"))return;
      if(!Object.keys(patch).length){
        saveKeys(identity,beta,nextKeys);
        dirty=false;close();toast("Shortcuts saved on this browser");return;
      }
      busy=true;sc.inert=true;save.disabled=true;status.textContent="Saving…";snapshot=null;
      await request("configure",{patch,base});
      written=true;
      if(beta){
        const actual=await warmSettings(request);
        if(Object.keys(patch).some(k=>actual.fields[k]!==patch[k]))throw Error("Check the saved values.");
      }
      if(!alive())return;
      if(keysChanged){
        try{saveKeys(identity,beta,nextKeys)}
        catch{dirty=false;close();toast("Settings saved · Browser blocked shortcut storage");await refresh();return}
      }
      dirty=false;close();
      toast(sample?"Sample settings applied":"Settings saved");
      await refresh();
    }catch(err){
      snapshot=null;
      if(!d.open)return toast("Settings saved · Sync again");
      alert.textContent=written?"Save accepted. Reopen to verify.":err.permanent?"Settings rejected. Check for conflicting changes before retrying.":err.message;
      if(written){dirty=false;root.removeAttribute("data-unsaved");sc.inert=true}
      status.textContent=written?"Check settings":"Not saved";
    }finally{busy=false;sc.inert=written;save.disabled=!dirty}
  };
  if(locked)sc.querySelectorAll("[name],#newModel,[data-drop],[data-adddate],[data-remove]").forEach(x=>x.disabled=true);
  if(save)save.textContent="Review changes";
  update();
  $("period").onchange = () => {
    const period = events.filter(
      (x) =>
        x.time.slice(0, 10) >= D.add(localDay(), 1 - Number($("period").value)),
    );
    if (sample || code === "TEST") {
      const totals = ["notify", "confirm", "snooze"].map(type =>
        [type, period.filter(x => x.type === type).length]);
      $("usage").innerHTML = block("TEST activity",totals.map(([k,n])=>info(({notify:"Notified",confirm:"Confirmed",snooze:"Snoozed"})[k],n)).join(""));
      return;
    }
    $("usage").innerHTML = ["notify", "confirm"]
      .map(
        (type) =>
          "<h3>" +
          type +
          "</h3>" +
          table(
            ["By", "Web", "Mail", "Mail share"],
            D.summarize(period.filter((x) => x.type === type)).map((u) => [
              u.actor,
              u.web,
              u.email,
              Math.round((100 * u.email) / (u.web + u.email)) + "%",
            ]),
          ),
      )
      .join("");
  };
  $("period").onchange();

  for(const [id,kind] of [["sample","daily"],["week","weekly"]]){
    const button=$(id);
    if(!button||!canSend)continue;
    button.onclick=async()=>{
      if(busy||dirty||!confirm("Send "+kind+" to "+(address||"the configured test inbox")+"?"))return;
      busy=true;sc.inert=true;alert.textContent="Sending…";
      try{
        const reply=await request(beta?"report":"testMail",{kind,requestId:crypto.randomUUID()});
        alert.textContent="Accepted by "+(reply.provider||"mail service");
      }catch(_){alert.textContent="Check the inbox before retrying."}
      finally{busy=false;sc.inert=false;snapshot=null}
    };
  }
}
