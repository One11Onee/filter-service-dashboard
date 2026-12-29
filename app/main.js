import { keyboardOrigin } from "./transitions.js";
import { reviewDrafts } from "./drafts.js";
import { simulation, displayName } from "./simulation.js";
import { prepareSnapshot,verifiedAccount } from "./snapshot.js";
import { ICONS, glyph } from "./icons.js";
import D from "./domain.js";
import {
  $,
  esc,
  api,
  fixtures,
  testProfile,
  localDay,
  queue,
  cache,
  purgeSnapshots,
  afterSaveRead,
} from "./store.js";
import { dialog, toast, check, options, input } from "./ui.js";
import {
  defaults,
  metrics,
  selectRows,
  paint,
  finishRows,
  collapseControl,
  printDialog,
  preparePaper,
} from "./grid.js";
import { selection } from "./calendar.js";
import { edit, history as showHistory, actionMenu, operate } from "./editor.js";
import { panel, warmSettings, clearSettings, recentAudit } from "./panel.js";
import { shortcut, showKeys } from "./shortcuts.js";
import { filters, expand, motion, rowFeedback } from "./interaction.js";
let p,
  service,
  rows = [],
  visible = [],
  server = [],
  f = defaults(),
  q,
  key,
  changes = [],
  testEvents = [],
  reading = 0,
  epoch = 0,
  as = "";
// A TEST preview changes only the view. Never forward a simulated identity to the bridge.
let preview = null, owner = null, switching = false;
const previewRoles = ["BOSS","ADMIN_H","ADMIN_A","ADMIN_L"];
function labelUsers(fields){
  if(!owner?.beta || !owner.it || service!=="TEST")return;
  for(const opt of $("as").options){
    const name=displayName(opt.value,fields,owner.actor);
    opt.textContent="View as: "+name;
    opt.title=name;
  }
}
function projectProfile(real){
  owner=real;
  if(!preview)return real;
  return {...real,role:preview.role,senior:preview.senior,
    green:preview.service==="GREEN",it:false,admin:false,
    canEdit:real.canEdit && preview.level==="Edit"};
}
async function switchPreview(role){
  const select=$("as"), stamp=epoch;
  select.value=preview?.role||"IT";
  if(switching || !owner?.it || !owner.beta || service!=="TEST")return;
  if(q?.pending || changes.length)return toast("Save changes before previewing");
  if(role!=="IT"&&!previewRoles.includes(role))return;
  switching=true;
  select.disabled=true;
  try{
    const fields=role==="IT"?null:(await warmSettings(request)).fields;
    if(stamp!==epoch || !owner?.it || service!=="TEST")return;
    if(q?.pending || changes.length || $("modal").open)return toast("Finish editing first");
    preview=fields?simulation(role,fields):null;
    $("simService").value="";
    p=projectProfile(owner);
    lastInput=null;
    reset();
    show();
    select.focus();
  }catch{toast("Could not load TEST permissions. Try again.")}
  finally{switching=false;select.disabled=false}
}
const searchIcon=glyph("search").replace("currentColor","#8795a7").replace("<svg ",'<svg xmlns="http://www.w3.org/2000/svg" ');
document.documentElement.style.setProperty("--search-icon",'url("data:image/svg+xml,'+encodeURIComponent(searchIcon)+'")');
const checkMask=ICONS.check.replace("currentColor","black").replace("<svg ",'<svg xmlns="http://www.w3.org/2000/svg" ');
document.documentElement.style.setProperty("--check-icon",'url("data:image/svg+xml,'+encodeURIComponent(checkMask)+'")');
const params = new URLSearchParams(location.search);
const beta = location.pathname.startsWith("/beta/");
const demo = !beta && (location.protocol === "file:" || params.has("demo"));
const test = () => service === "Test";
let health = {};
let syncState = "", lastUndo, readbackWarning = false;
const sampleFields = {
  MODE: "Normal",
  AUTOSAVE_SECONDS: "10",
  HIGHLIGHT: "0",
  NOTICE: "",
  PRINT: "0,1",
  OPTIONS_RED_FILTER: "Carbon:180,RO:365,Sediment:90",
  ROLE_ADMIN_A: "admin@example.invalid",
  WEEKLY_ENABLED: "FALSE",
  WEEKLY_DAY: "1",
  HOLIDAY_EXTRA: "",
  WORK_EXTRA: "",
  NOTICE_START: "",
  NOTICE_END: "",
  ACCESS_ADMIN_A_RED: "Edit",
  ACCESS_ADMIN_A_GREEN: "View",
  WEEKLY_TO: "",
  DAILY_DISABLED: "FALSE",
  ENABLE_MS_GRAPH: "TRUE",
  TO_EMAIL: "sample@example.invalid",
};
async function sampleRequest(action, data) {
  if (action === "settings")
    return {
      fields: { ...sampleFields },
      health: { Data: "In this tab only", Email: "Disabled" },
      issues: [],
      events: testEvents,
    };
  if (action !== "configure") throw Error("Offline sample");
  const next = { ...sampleFields, ...data.patch };
  if (!next.PRINT) throw Error("Select a default print status");
  if (!/^(?:[1-9]|[1-5][0-9]|60)$/.test(next.AUTOSAVE_SECONDS))
    throw Error("Choose 1 to 60 seconds");
  const cycles = Object.fromEntries(
    next.OPTIONS_RED_FILTER.split(",")
      .filter(Boolean)
      .map((pair) => {
        const [model, days] = pair.split(":");
        return [model, Number(days)];
      }),
  );
  Object.assign(sampleFields, next);
  Object.assign(p, {
    autosave: Number(next.AUTOSAVE_SECONDS),
    highlight: Number(next.HIGHLIGHT),
    print: next.PRINT,
    calendar: D.calendar(next),
    notice: (!next.NOTICE_START || next.NOTICE_START <= localDay()) &&
      (!next.NOTICE_END || next.NOTICE_END >= localDay()) ? next.NOTICE : "",
    mode: next.MODE,
    canEdit: next.MODE === "Normal",
    options: {
      ...p.options,
      redFilter: Object.keys(cycles),
      filterCycles: cycles,
    },
    dataWarning: [
      "Sample only. Changes reset on reload.",
      next.MODE === "Normal" ? "" : next.MODE,
    ]
      .filter(Boolean)
      .join(" / "),
  });
  if (!p.canEdit) f.select = false;
}
const countLabel = (n) => n + (n === 1 ? " change" : " changes");
function syncUI(msg = syncState) {
  syncState = msg;
  const n = changes.length,
    seconds = q?.seconds || 0,
    b = $("sync"),
    island = $("island");
  const failed = q?.blocked || msg === "Waiting to sync" || msg.startsWith("Sync failed"),
    saving = msg.startsWith("Saving");
  const label = failed
    ? msg
    : n
      ? saving
        ? "Saving " + n + "…"
        : n +
          (n === 1 ? " change" : " changes") +
          (seconds ? " · " + seconds + "s" : " pending")
      : msg || "Ready";
  b.hidden = !n;
  $("reviewDrafts").hidden=!n || saving || !!failed || changes.some(op=>op.type==="reverse");
  $("reviewDrafts").disabled=!!q?.reviewing;
  b.disabled = saving;
  b.textContent = failed ? "Retry" : "Save" + (n ? " (" + n + ")" : "");
  b.title = label;
  island.classList.toggle("err", !!failed);
  island.classList.toggle("syncing", saving || msg.startsWith("Syncing"));
  if (
    (!island.classList.contains("expanded") ||
      island.querySelector("button")) &&
    $("islandText").textContent !== label
  )
    $("islandText").textContent = label;
}
setInterval(() => {
  if (q?.pending || syncState) syncUI();
}, 500);

import { startRequest, startSession, renderTime, cacheResult } from "./performance.js";
const request = (action, data = {}) => {
  if(preview && !["read","settings"].includes(action))throw Error("Exit preview first");
  if (test() || demo) throw Error("Test mode is isolated");
  const target = service, stamp = epoch, start = performance.now();
  const end=startRequest(action);
  let timing,report;
  const track = (ok) => {
    end(ok,timing,report);
    if (target !== service || stamp !== epoch || !["save","read"].includes(action)) return;
    const label = action === "read" ? "Last sync" : "Last save";
    health[label] = (ok ? "OK" : "Failed") + " · " +
      new Date().toLocaleTimeString("en-GB", { timeZone:"Asia/Kuala_Lumpur" }) +
      " MYT · " + ((performance.now() - start)/1000).toFixed(2) + " s";
  };
  return api(action, { sheet: service, viewAs: as, ...data },(header,meta)=>{timing=header;report=meta}).then(
    result => {
      track(true);
      if(action==="settings" && stamp===epoch && result?.fields)labelUsers(result.fields);
      return result;
    },
    error => { track(false); throw error; },
  );
};
let lastInput, lastDay, pendingFrame, lastServer, lastOps;
function updateViewport() {
  const grid = $("grid");
  if (!grid.offsetWidth) return;
  const top = grid.getBoundingClientRect().top;
  grid.style.setProperty(
    "--available",
    Math.max(275, window.innerHeight - top - 36) + "px",
  );
}
const observer = new ResizeObserver(updateViewport);
for (const el of document.querySelectorAll(
  "header,#metrics,.controls-bar,#bulk,#notice,#approvalCard",
))
  observer.observe(el);
window.addEventListener("resize", updateViewport);
import { filterFeedback } from "./motion.js";
function applyFilter(control){
  cancelAnimationFrame(pendingFrame);
  $("grid").scrollTop=0;
  redraw(true);
  filterFeedback(control,$("grid"),$("count"));
}
let preparedRows;
function redraw(prioritizeViewport=false) {
  const start=performance.now();
  p.today = localDay();
  const source=preview?.service?preview.rows:server;
  let predicted = preview && !p.senior ? source.filter(r=>!r.archived) : source;
  try {
    if(changes.length)predicted=(server===lastServer && changes===lastOps && lastDay===p.today)
      ? lastInput : D.apply(server,changes,p).rows;
  } catch (e) {
    $("sync").textContent = e.message;
  }
  if (predicted !== lastInput || lastDay !== p.today) {
    rows = (!changes.length && !preview && preparedRows?.(p,predicted)) || predicted.map((r) => D.view(r, p.today));
    preparedRows=undefined;
    lastServer=server;
    lastOps=changes;
    lastInput = predicted;
    lastDay = p.today;
  }
  metrics(rows, f);
  visible = selectRows(rows, f, $("search").value);
  if (f.selected.size) f.selected = selection(visible, f.selected);
  const n = paint(visible, f, p, prioritizeViewport===true || prioritizeViewport==="opening");
  filters(f, p, applyFilter);
  $("count").textContent =
    n.toLocaleString("en-US") + (n===1?" customer":" customers") + " · " +
    visible.length.toLocaleString("en-US") + " of " +
    rows.length.toLocaleString("en-US") + (rows.length===1?" filter":" filters");
  const pending = rows.filter((r) => r.approval === "PENDING_DELETE");
  $("approvalCard").hidden = !pending.length || !p.senior || !p.canEdit;
  if(!$("approvalCard").hidden)$("approvalCard").innerHTML =
    "<b>Pending Deletion Approvals</b>" +
    pending
      .map(
        (r) =>
          '<p data-id="' +
          esc(r.id) +
          '">' +
          esc(r.name) +
          " · " +
          esc(r.item) +
          ' <button class="success" data-act="approve">Approve</button> <button class="danger" data-act="reject">Reject</button></p>',
      )
      .join("");
  $("bulk").hidden = !f.select;
  if(f.select)$("bulk").innerHTML =
    "<b>" +
    f.selected.size +
    " selected</b> " +
    ["All visible", "Notify", "Confirm", "Snooze", "Cancel"]
      .map((s) => {
        const icon = { Notify: ICONS.bell, Confirm: ICONS.check }[s] || "";
        const cls = { Notify: "info", Confirm: "success" }[s] || "";
        return (
          '<button class="' +
          cls +
          '"' +
          (["Notify", "Confirm", "Snooze"].includes(s) ? " data-bulk" : "") +
          (f.selected.size === 0 && ["Notify", "Confirm", "Snooze"].includes(s)
            ? " disabled"
            : "") +
          ">" +
          icon +
          s +
          "</button>"
        );
      })
      .join(" ");
  renderTime(start,prioritizeViewport===true?"filter":"first");
}
function notice(force = false) {
  if (!preview && service === "TEST" && !p.canEdit && !p.dataWarning)
    p.dataWarning = p.beta && p.it ? "Records are read only · Review IT Panel → General" : "Read only. TEST data and settings cannot be changed here.";
  const k = "read:" + p.email + ":" + service;
  $("updates").hidden = !p.notice;
  const showNotice = p.notice && (force || localStorage.getItem(k) !== p.notice);
  const bar = $("notice");
  bar.hidden = !p.dataWarning && !showNotice;
  bar.textContent = p.dataWarning || "";
  if (!showNotice) return;
  bar.insertAdjacentHTML("beforeend", (p.dataWarning ? " · " : "") + esc(p.notice) + " <button>Got it</button>");
  $("notice").querySelector("button").onclick = () => {
    localStorage.setItem(k, p.notice);
    notice();
  };
}
function welcomeScreen(failure){
  const host=$("welcome");
  host.hidden=false;
  host.innerHTML='<div class="welcome-overlay show"><div class="welcome-card"><img src="/logo.png" alt="Itsaso" class="welcome-logo"><h2 class="welcome-title"></h2><p class="welcome-sub" role="status"></p><div class="ios-spinner" aria-hidden="true"></div></div></div>';
  const account=verifiedAccount().split("@")[0];
  host.querySelector("h2").textContent=account?"Welcome, "+account:"Welcome";
  const message=host.querySelector("p");
  message.textContent="Loading your profile & records…";
  if(!failure)return;
  message.textContent="Sync failed · "+failure;
  host.querySelector(".ios-spinner").remove();
  const actions=document.createElement("div");
  actions.className="welcome-actions";
  for(const [label,action] of [["Retry","refresh"],["Log out","logout"]]){
    const button=document.createElement("button");
    button.type="button";button.textContent=label;
    if(action==="refresh")button.className="primary";
    button.onclick=()=>$(action).click();
    actions.append(button);
  }
  message.after(actions);
}
function show() {
  $("workspace").hidden = false;
  const greeting=$("welcome").querySelector(".welcome-overlay");
  if(greeting){
    if(!verifiedAccount())greeting.querySelector("h2").textContent="Welcome, "+String(p.actor||p.email||"Back").split("@")[0];
    greeting.querySelector("p").textContent="Your records are ready";
    greeting.style.pointerEvents="none";
    document.body.append(greeting);
    setTimeout(()=>greeting.classList.add("fade-out"),520);
    setTimeout(()=>greeting.remove(),1020);
  }
  $("welcome").hidden = true;
  $("user").textContent = p.actor + (service === "TEST" ? " · TEST" : "");
  $("addNewBtnText").textContent = test()
    ? "Add New (Sample)"
    : "Add New (" + service + ")";
  $("usageMultiSelect").hidden = p.green;
  $("appToolbar").hidden = false;
  $("panel").hidden = !p.it || (p.beta && service !== "TEST");
  $("audit").hidden = (!!preview && (!preview.service || !["Edit","View"].includes(preview.level))) || !p.senior || (p.beta && service !== "TEST");
  $("as").hidden = p.beta ? !(service==="TEST" && owner?.it) : !p.admin || test() || service==="TEST";
  if(p.beta){
    $("as").value=preview?.role||"IT";
    $("service").disabled=!!preview;
    $("refresh").disabled=!!preview;
    $("rolePreview").hidden=!preview;
    if(preview)$("roleSummary").textContent=preview.label+" · "+(preview.service?
      "Fictional data · "+(p.canEdit?"Local edits only":preview.level==="View"||preview.level==="Edit"?"Read only":"No access"):
      "Read-only TEST   /   "+preview.summary);
  }
  $("select").hidden = $("add").hidden = !p.canEdit;
  $("service").value = service;
  $("service").hidden = $("service").options.length < 2;
  document.body.classList.toggle("testing", test() || service === "TEST");
  showKeys(p.email,!!p.beta);
  $("user").title = "v2.0.0-beta.23.2";
  notice();
  redraw("opening");
}
function reset() {
  f = defaults();
  $("search").value = "";
  collapseControl(false);
}
let settingsTimer;
function scheduleSettings(){
  clearTimeout(settingsTimer);
  if(!p?.it||!p.beta||service!=="TEST"||params.has("action"))return;
  const stamp=epoch;
  settingsTimer=setTimeout(()=>{
    if(stamp===epoch&&!q?.pending&&!document.hidden&&p?.it&&service==="TEST")
      warmSettings(request).catch(()=>{});
  },650);
}
async function load(target) {
  if (q?.pending) throw Error("Finish syncing before switching");
  owner=preview=null;
  $("rolePreview").hidden=$("as").hidden=true;
  $("service").disabled = true;
  $("panel").hidden = $("audit").hidden = $("add").hidden = true;
  $("island").querySelector("button")?.remove();
  clearTimeout(settingsTimer);
  clearSettings();
  const id = ++epoch;
  startSession();
  health = { "Last sync":"Not checked this session", "Last save":"No save this session" };
  $("island").classList.remove("expanded");
  $("islandText").textContent = "Ready";
  reset();
  changes = [];
  lastUndo = null;
  readbackWarning = false;
  server = [];
  service = target;
  q = null;
  p = null;
  syncUI("");
  $("workspace").hidden = true;
  $("grid").replaceChildren();
  $("appToolbar").hidden = !beta || !$("service").options.length;
  $("welcome").hidden = false;
  preparedRows=undefined;
  if(beta)welcomeScreen();
  else $("welcome").innerHTML='<div class="ios-spinner"></div>Syncing…';
  if (test()) {
    $("service").disabled = false;
    p = {
      ...testProfile,
      service: "Test",
      dataWarning:
        "Sample data only. Changes reset on reload. No Sheets or email connection.",
    };
    server = fixtures();
    testEvents = [];
    p.autosave = 10;
    q = queue(
      null,
      async (batch) => D.apply(server, batch.ops, p),
      (msg, ops) => {
        const done = syncState.startsWith("Saving") && !msg && !ops.length;
        changes = ops;
        syncUI(msg);
        redraw();
        if (done) {clearSettings();toast("Saved in Sample");}
      },
      async (result) => {
        server = result.rows;
        testEvents.push(
          ...result.changes.map((x) => ({
            ...x.after,
            actor: p.actor,
            type: x.type,
            source: "Test",
            time: localDay(),
          })),
        );
      },
      () => p.autosave,
    );
    show();
    return;
  }
  syncUI("Syncing…");
  // The TEST read includes the fresh profile. Never run session then read serially.
  const cold = beta && !localStorage.getItem("beta-has:" + target);
  let initial=null, loading=true;
  if(beta && target==="TEST" && !cold && id===1)
    prepareSnapshot(()=>loading && id===epoch).then(ready=>{
      if(loading && id===epoch)preparedRows=ready;
    }).catch(()=>{if(loading && id===epoch)cacheResult("Unavailable")});
  try{
    if(cold || (beta && target==="TEST"))initial=await request("read");
  }finally{
    loading=false;
  }
  let session = initial ? initial.profile : await request("session", { sheet: target || undefined });
  const requested = target;
  if (id !== epoch) return;
  target =
    target ||
    localStorage.getItem("last:" + session.email + ":" + session.role);
  service = session.sheets.includes(target) ? target : session.sheets[0];
  if (
    service &&
    service !== requested &&
    (requested || (service !== "RED" && !session.previewReadOnly))
  ) {
    session = await request("session", { sheet: service });
    if (id !== epoch) return;
    if (!session.sheets.includes(service)) throw Error("No service access");
  }
  localStorage.setItem("last:" + session.email + ":" + session.role, service);
  if (!service) throw Error("No service access");
  p = projectProfile({ ...session, green: service === "GREEN", service });
  $("service").innerHTML = options(p.sheets, service);
  for (const opt of $("service").options) {
    const v = opt.value;
    opt.textContent =
      { RED: "RED: Water Filter Service", GREEN: "GREEN: Itsaso Filter" }[v] ||
      v;
    opt.value = v;
  }
  $("as").innerHTML = options(
    ["IT", ...previewRoles],
    as || "IT",
  );
  if(p.beta && p.it && service==="TEST"){
    const choices=$("as");
    for(const opt of choices.options)opt.value=opt.value;
    labelUsers();
    const labelRoles=()=>warmSettings(request).then(({fields})=>{
      if(id!==epoch)return;
      labelUsers(fields);
    }).catch(()=>{});
    choices.onfocus=choices.onpointerenter=labelRoles;
  }else $("as").onfocus=$("as").onpointerenter=null;
  $("appToolbar").hidden = false;
  $("panel").hidden = !p.it || (p.beta && service !== "TEST");
  $("audit").hidden = $("as").hidden = true;
  $("user").textContent = p.actor;
  key = [p.email, p.role, service].join(":");
  const lookup=performance.now();
  const snapshot = initial ? initial.rows : await cache("snapshot:" + key);
  if (id !== epoch) return;
  if(!initial||cold)cacheResult(initial?"Cold start":snapshot?"Hit":"Miss",initial?undefined:lookup);
  if (service === "TEST" && !p.beta) p.canEdit = false;
  if (snapshot) server = snapshot;
  if (initial) await remember();
  if (id !== epoch) return;
  q = queue(
    "queue:" + key,
    (b) => request("save", b),
    (msg, ops) => {
      if (id !== epoch) return;
      // A queue progress change alone does not alter any record.
      if(server===lastServer && ops.length===changes.length && ops.every((op,i)=>op===changes[i])){
        syncUI(msg);
        return;
      }
      const completed = syncState.startsWith("Saving") && !msg && !ops.length;
      changes = ops;
      syncUI(msg);
      if (completed) {
        clearSettings();
        if (readbackWarning)
          toast("Customer details changed · Review latest data");
        else toast("All changes saved", lastUndo);
        readbackWarning = false;
        lastUndo = null;
      }
      redraw();
    },
    async (reply, batch) => {
      reading++;
      if (reply.reload) {
        const { result: actual, mismatch } = await afterSaveRead(
          () => request("read"), batch.ops,
        );
        readbackWarning ||= mismatch;
        server = actual.rows;
        p = projectProfile({ ...actual.profile, green: service === "GREEN", service });
      } else {
        const map = new Map(server.map((r) => [r.id, r]));
        reply.delta.forEach((r) => map.set(r.id, r));
        server = [...map.values()].filter((r) => p.senior || !r.archived);
      }
      await remember();
    },
    () => p.autosave,
  );
  // Never replay pending edits over an empty dataset after cache eviction.
  const fetched = !snapshot && p.canEdit;
  if (fetched) {
    const current = await request("read");
    if (id !== epoch) return;
    server = current.rows;
    p = projectProfile({ ...current.profile, green: service === "GREEN", service });
    await remember();
    if (id !== epoch) return;
  }
  if (p.canEdit && (p.beta || service !== "TEST")) await q.restore();
  if (id !== epoch) return;
  $("service").disabled = false;
  if (snapshot || fetched) show();
  if ((initial || fetched) && !q.pending) syncUI("");
  else if (!q.pending) await refresh();
  if(id===epoch)scheduleSettings();
}
async function remember() {
  const valid = !p.dataWarning || (p.beta && !p.canEdit &&
    ["RED","GREEN"].includes(service) && p.dataWarning === service + " · Read only");
  const marker = "beta-has:" + service;
  await cache("snapshot:" + key, valid ? server : null);
  if (beta) {
    if (valid) localStorage.setItem(marker, String(Date.now()));
    else localStorage.removeItem(marker);
  }
}
let readingNow;
function refresh(){
  if(test()||q?.pending)return syncRecords();
  if(readingNow?.id===epoch && readingNow.version===reading)return readingNow.task;
  const task=syncRecords();
  readingNow={id:epoch,version:reading,task};
  const done=()=>{if(readingNow?.task===task)readingNow=null};
  task.then(done,done);
  return task;
}
async function syncRecords() {
  if (test()) {
    if (q?.pending) return q.retry();
    show();
    toast("Test · Simulated data");
    return;
  }
  if (q?.pending) {
    if (
      q.blocked &&
      confirm(
        "Save rejected: " +
          syncState +
          " · Discard unsynced changes and reload? Cancel keeps them for retry.",
      )
    ) {
      await q.discard();
      lastUndo = null;
    } else return q.retry();
  }
  const seq = ++reading,
    id = epoch;
  syncUI("Syncing…");
  let result;
  try {
    result = await request("read");
  } catch (err) {
    if (id !== epoch || seq !== reading || q.pending) return;
    syncUI("Sync failed · Retry");
    throw err;
  }
  if (seq !== reading || id !== epoch || q.pending) return;
  p = projectProfile({ ...result.profile, green: service === "GREEN", service });
  if (service === "TEST" && !p.beta) p.canEdit = false;
  server = result.rows;
  await remember();
  if (id !== epoch || seq !== reading || q.pending) return;
  syncUI("");
  show();
}
async function save(ops) {
  if (!p?.canEdit) throw Error("Read only");
  if(preview){
    const local=preview,undo=local.apply(ops,p);
    f.selected.clear();f.select=false;
    redraw();
    toast("Simulation only",()=>{
      if(preview===local && undo()){redraw();toast("Simulation undone")}
    });
    return;
  }
  if (!q) throw Error("Wait for sync");
  if (
    !test() &&
    ops.some(
      (x) =>
        x.base &&
        !server.some((r) => r.id === x.base.id && r.cid === x.base.cid),
    )
  )
    throw Error("Wait for new records to sync");
  D.apply(server, [...changes, ...ops], p);
  f.selected.clear();
  f.select = false;
  const stamp = epoch,
    feedback = rowFeedback(ops),
    ticket = await q.push(ops);
  if (stamp === epoch) feedback?.();
  const undo = async () => {
    if(preview)return toast("Exit preview first");
    lastUndo = null;
    if (stamp !== epoch) throw Error("Return to the original service");
    if (await q.cancel(ticket)) return toast("Change removed");
    if (!ticket.batch.sent) return toast("Review remaining changes");
    if (test()) return toast("Already saved in Sample");
    if (q.blocked) throw Error("Resolve sync first");
    await q.push([
      { type: "reverse", target: ticket.batch.batch, group: ticket.ops[0].group },
    ]);
    toast("Undo queued");
  };
  if (!test()) lastUndo = undo;
  toast(countLabel(changes.length), undo);
  syncUI();
}
function commit(ops) {
  const group = crypto.randomUUID();
  return save(ops.map((o) => ({ ...o, group })));
}
async function act(type, r) {
  if (type === "toggle") {
    finishRows();
    const closed = !f.collapsed.has(r.cid);
    if (closed) f.collapsed.add(r.cid);
    else f.collapsed.delete(r.cid);
    const body = $("grid").querySelector(
      'tbody[data-cid="' + CSS.escape(r.cid) + '"]',
    );
    if (body) expand([body], closed);
    collapseControl(!$("grid").querySelector("tbody:not(.is-collapsed) .group-parent-row"));
    return;
  }
  if (type === "group") {
    const group = visible.filter((x) => x.cid === r.cid && !x.archived);
    const remove = group.every((x) => f.selected.has(x.id));
    for (const x of group)
      if (remove) f.selected.delete(x.id);
      else f.selected.add(x.id);
    return redraw();
  }
  if (type === "more") return actionMenu(r, p, act);
  if (type === "note" || type === "edit")
    return edit(rows, p, commit, r, type === "note");
  if (type === "history")
    return showHistory(async()=>preview?preview.events:test()?testEvents.filter(x=>x.cid===r.cid).reverse():
      (await request("history",{cid:r.cid})).events,r);
  return operate(type, [r], commit, p.calendar);
}
function filter() {
  const get = (k) => [...new Set(rows.map((r) => r[k]).filter(Boolean))].sort();
  dialog(
    "Filters",
    D.statuses
      .map((x, i) =>
        i === 3 && !p.senior ? "" : check("s" + i, x, f.status.includes(i)),
      )
      .join("") +
      ["notified", ...(p.green ? [] : ["usage"])]
        .map(
          (k) =>
            "<label>" +
            k +
            '<select name="' +
            k +
            '">' +
            options(["All", "Yes", "No"], f[k]) +
            "</select></label>",
        )
        .join("") +
      (p.green
        ? ""
        : '<label>Model<select name="model">' +
          options(["", ...get("item")], f.model) +
          "</select></label>") +
      '<label>Days<select name="cycles">' +
      options(["", ...get("days")], f.cycles) +
      "</select></label>",
    "Apply",
    (d) => {
      f.status = D.statuses.map((_, i) => i).filter((i) => d.has("s" + i));
      for (const k of ["usage", "notified", "model", "cycles"])
        if (d.has(k)) f[k] = d.get(k);
      f.approval = false;
      applyFilter($("filters"));
    },
  );
}
function handlers() {
  $("reviewDrafts").onclick=()=>{
    if(!q||preview||!changes.length||$("modal").open)return;
    reviewDrafts(q,changes,next=>D.apply(server,next,p),()=>{
      lastUndo=null;
      $("island").querySelector("button")?.remove();
      syncUI();
    });
  };
  $("simService").onchange=()=>{
    if(!preview)return;
    preview.select($("simService").value);
    p=projectProfile(owner);
    reset();show();
  };
  $("service").onchange = (ev) => {
    const target = ev.target.value;
    ev.target.value = service;
    if (q?.pending) return toast("Finish syncing before switching");
    load(target).catch(error);
  };
  $("exitPreview").onclick=()=>switchPreview("IT");
  $("as").onchange = (ev) => {
    if(beta)return switchPreview(ev.target.value);
    if (q?.pending) {
      ev.target.value = as || "IT";
      return toast("Wait for sync");
    }
    as = ev.target.value;
    load(service);
  };
  $("sync").onclick = $("refresh").onclick = () => {
    motion(
      $("refresh").querySelector("svg"),
      [{ transform: "rotate(-270deg)" }, { transform: "none" }],
      370,
    );
    if ($("service").disabled) return;
    clearSettings();
    if (!q || !$("welcome").hidden) return load(service).catch(error);
    return refresh().then(scheduleSettings);
  };
  $("updates").onclick = () => notice(true);
  $("search").placeholder = "Search customer, remark, ID…";
  $("search").oninput = () => {
    f.selected.clear();
    cancelAnimationFrame(pendingFrame);
    pendingFrame = requestAnimationFrame(() => {
      if (p){$("grid").scrollTop=0;redraw(true)}
    });
  };
  $("reset").onclick = () => {
    reset();
    applyFilter($("reset"));
  };
  $("select").onclick = () => {
    f.select = !f.select;
    f.selected.clear();
    redraw();
  };
  $("collapse").onclick = () => {
    finishRows();
    const fold = $("collapse").dataset.closed!=="true";
    const groups = [...$("grid").querySelectorAll(".group-parent-row")].map(
      (x) => x.parentNode,
    );
    for (const body of groups)
      if (fold) f.collapsed.add(body.dataset.cid);
      else f.collapsed.delete(body.dataset.cid);
    expand(groups, fold);
    collapseControl(fold);
  };
  $("filters").onclick = filter;
  $("add").onclick = () => edit(rows, p, commit);
  $("printQuick").onclick = () => printDialog(rows,p);
  window.onbeforeprint = () => {
    if (p && !$("paper").dataset.custom) preparePaper(rows, p);
  };
  window.onafterprint = () => {
    delete $("paper").dataset.custom;
  };
  $("panel").addEventListener("pointerenter",()=>{
    if(p?.it && p.beta && service==="TEST" && !q?.pending)warmSettings(request).catch(()=>{});
  });
  $("panel").onclick = () => {
    if (q?.pending) return toast("Finish syncing before changing settings");
    return panel(
      test() ? sampleRequest : request,
      test() ? show : refresh,
      test() ? "Sample" : service,
      !!p.beta,
      { ...health },
      p.email,
    );
  };
  $("audit").onclick = () => {
    if(!p?.senior || (p.beta&&service!=="TEST"))return;
    if(preview)return showHistory(async()=>preview.events);
    const names=new Map(server.map(r=>[String(r.cid),r.name]));
    const enrich=events=>events?.map(x=>({...x,name:x.name||(names.has(String(x.cid))?names.get(String(x.cid))+" (current)":"")}));
    showHistory(async()=>enrich(test()?[...testEvents].reverse():(await request("audit")).events),
      null,p.beta&&p.it&&service==="TEST"?enrich(recentAudit()):null);
  };
  $("metrics").onclick = (ev) => {
    const b = ev.target.closest("[data-k]");
    if (!b) return;
    const i = +b.dataset.k;
    f.approval = i === 4 && !f.approval;
    f.status =
      i < 3 && !(f.status.length === 1 && f.status[0] === i) ? [i] : [0, 1, 2];
    f.sort = i === 5 ? "late" : "cid";
    f.dir = i === 5 ? -1 : 1;
    f.selected.clear();
    applyFilter(b);
  };
  $("approvalCard").onclick = $("grid").onclick = (ev) => {
    const el = ev.target.closest("button,input,th,[data-act]") || ev.target;
    if (el.dataset.sort) {
      f.dir = el.dataset.sort === f.sort ? -f.dir : 1;
      f.sort = el.dataset.sort;
      const top = new Map(
        [...$("grid").querySelectorAll("tbody")].map((b) => [
          b,
          b.getBoundingClientRect().top,
        ]),
      );
      redraw();
      for (const [b, y] of top) {
        let rect = b.getBoundingClientRect(),
          dy = y - rect.top;
        if (dy && rect.bottom > 0 && rect.top < innerHeight)
          motion(
            b,
            [{ transform: "translateY(" + dy + "px)" }, { transform: "none" }],
            310,
          );
      }
      return;
    }
    if (el.dataset.pick) {
      el.checked
        ? f.selected.add(el.dataset.pick)
        : f.selected.delete(el.dataset.pick);
      $("bulk").querySelector("b").textContent = f.selected.size + " selected";
      $("bulk").querySelectorAll("[data-bulk]").forEach(b => b.disabled = !f.selected.size);
      return;
    }
    if (el.dataset.act)
      act(
        el.dataset.act,
        rows.find((r) => r.id === el.closest("[data-id]").dataset.id),
      );
  };
  $("bulk").onclick = (ev) => {
    const button = ev.target.closest("button");
    if (!button || button.disabled) return;
    const label = button.textContent;
    if (label === "Cancel") {
      f.select = false;
      f.selected.clear();
      return redraw();
    }
    if (label === "All visible") {
      f.selected = new Set(visible.filter((r) => !r.archived).map((r) => r.id));
      return redraw();
    }
    return operate(
      label.toLowerCase(),
      visible.filter((r) => f.selected.has(r.id)),
      commit, p.calendar,
    );
  };
  {
    const root=document.documentElement,k="theme",vals=["auto","dark","light"];
    const applyTheme=()=>{
      const theme=localStorage[k]||"auto";
      if(theme==="auto")delete root.dataset.theme;
      else root.dataset.theme=theme;
      $("themeText").textContent={auto:"Auto",dark:"Dark",light:"Light"}[theme];
    };
    applyTheme();
    $("theme").onclick=()=>{
      localStorage[k]=vals[(vals.indexOf(localStorage[k]||"auto")+1)%vals.length];
      applyTheme();
    };
  }
  $("logout").onclick = async () => {
    if (q?.pending) return toast("Sync changes first");
    clearTimeout(settingsTimer);clearSettings();
    await purgeSnapshots();
    for (const k of Object.keys(localStorage))
      if (k.startsWith("wf_") || k.startsWith("read:"))
        localStorage.removeItem(k);
    if (demo) location.reload();
    else location.href = "/cdn-cgi/access/logout";
  };
  window.addEventListener("online", () => {
    if (q && !q.blocked && !test() && !$("service").disabled) refresh().catch(error);
  });
  window.onbeforeunload = (e) => {
    if ((!test() && q?.pending) || document.querySelector("dialog[open] .ip[data-unsaved]")) {
      e.preventDefault();
      e.returnValue = true;
    }
  };
  // The online listener above retries transient failures only. A conflict needs review.
  window.onkeydown = (e) => {
    if(e.defaultPrevented||e.isComposing)return;
    const action=shortcut(e);
    if(action && !$("workspace").hidden && !$("modal").open && !$(action).hidden &&
       (action==="add" ? p?.canEdit : p?.it)){
      e.preventDefault();
      if(!e.repeat)$(action).click();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p" && p) {
      e.preventDefault();
      if (!e.repeat && !$("modal").open && !$("workspace").hidden) {keyboardOrigin();printDialog(rows,p);}
    }
  };
}
async function mail() {
  const type = params.get("action"),
    id = params.get("id"),
    rev = params.get("rev");
  service = params.get("sheet");
  if (beta && service !== "TEST") throw Error("Only TEST email actions are available here");
  const dashboard=()=> {
    const link=document.createElement("a");
    link.href=beta?"/beta/":"/";
    link.textContent="Open dashboard";
    $("welcome").append(link);
  };
  let row,profile;
  try{
    if(!["notify","confirm"].includes(type)||!id||!rev)throw Object.assign(Error("Invalid link"),{permanent:true});
    ({row,profile}=await request(beta?"mailView":"link",{id,rev,type}));
  }catch(error){
    $("welcome").textContent=error.permanent?"This action is no longer available. Check the current record. ":"Unable to check this action. Reload to retry. ";
    dashboard();
    return;
  }
  const label = type === "notify" ? "Mark as notified" : "Confirm replacement";
  $("welcome").innerHTML =
    "<h2>" +
    esc(row.name) +
    "</h2><p>" +
    esc(row.item) +
    " · " +
    row.days +
    " days</p>";
  dashboard();
  const batch = crypto.randomUUID();
  dialog(
    label,
    "<h3>" +
      esc(row.name) +
      "</h3><p>" +
      esc(row.item) +
      " · " +
      row.days +
      " days</p>" +
      (type === "confirm"
        ? input(
            "date",
            "Confirmation date",
            profile.today,
            "date",
            'required max="' + profile.today + '"',
          )
        : ""),
    label,
    async (data) => {
      if (beta) {
        try{await request("mailCommit", {type,id,rev,batch,date:data.get("date")})}
        catch(err){
          if(!err.permanent)throw Error("Delivery uncertain. Check the dashboard before retrying.");
          $("welcome").textContent="The record changed or the link expired. ";
          dashboard();
          return;
        }
      }
      else await request("save", {
        source: "Email",
        batch,
        ops: [{ type, id, base: row, date: data.get("date") }],
      });
      $("welcome").innerHTML =
        "<h2>Updated successfully</h2><p>You can close this tab.</p>";
      dashboard();
    },
  );
}
function error(e) {
  toast(e.message);
  if (!$("welcome").hidden) {
    $("service").disabled = false;
    $("appToolbar").hidden = false;
    $("panel").hidden = $("add").hidden = $("audit").hidden = $("as").hidden = true;
    syncUI("Sync failed · Retry");
    if(beta && !params.has("action"))welcomeScreen(e.message||"Unable to load records");
    else $("welcome").textContent = e.message;
    if (!beta && !demo && !params.has("action")) {
      const link = document.createElement("a");
      link.href = "?demo";
      link.textContent = "Open sample dashboard (no connection)";
      $("welcome").append(document.createElement("br"), link);
    }
  }
}
window.onunhandledrejection = (e) => error(e.reason);
window.onerror = (msg) => toast(String(msg));
handlers();
if (!demo && params.has("action")) mail().catch(error);
else {
  if (demo) {
    $("service").innerHTML = "<option value=Test>Sample</option>";
    $("logout").title = "Reset offline demo";
  }
  load(demo ? "Test" : beta ? "TEST" : null).catch(error);
  setInterval(() => {
    if (!document.hidden && !test() && q && !q.pending && p && !$("modal").open && !$("service").disabled)
      refresh().catch(error);
  }, 60000);
}
