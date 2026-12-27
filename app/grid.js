import D from "./domain.js";
import { esc as e, $ } from "./store.js";
import { dialog, check } from "./ui.js";
import { ICONS, GROUP_CHEVRON_SVG } from "./icons.js";
import { motion } from "./interaction.js";
const active = (r) => r.status !== 3;
export const defaults = () => ({
  sort: "cid",
  dir: 1,
  status: [0, 1, 2],
  notified: "All",
  usage: "All",
  model: "",
  cycles: "",
  approval: false,
  collapsed: new Set(),
  selected: new Set(),
  select: false,
});
function totals(rows) {
  const n=[0,0,0,0,0,0];
  for(const r of rows){
    if(!active(r))continue;
    n[3]++;
    if(r.approval==="PENDING_DELETE")n[4]++;
    if(!r.usage)continue;
    if(r.status>=0&&r.status<3)n[r.status]++;
    n[5]=Math.max(n[5],r.late||0);
  }
  n[5]+="d";
  return n;
}
export function metrics(rows, f) {
  const n = totals(rows);
  for (const node of $("metrics").children) {
    const i = Number(node.dataset.k),
      val = node.querySelector(".val");
    const value = String(n[i]).replace(/d$/, "");
    if (val.textContent !== value) {
      val.textContent = value;
      motion(
        val,
        [
          { transform: "translateY(3px)", opacity: 0.6 },
          { transform: "none", opacity: 1 },
        ],
        180,
      );
    }
    node.setAttribute(
      "aria-pressed",
      String(
        i === 5
          ? f.sort === "late"
          : i === 4
            ? f.approval
            : i < 3 && f.status.length === 1 && f.status[0] === i,
      ),
    );
  }
}
const searchTerms=new WeakMap();
function searchable(row){
  let term=searchTerms.get(row);
  if(term===undefined){
    term=[row.name,row.remark,row.item,row.cid,row.id].join(" ").toLowerCase();
    searchTerms.set(row,term);
  }
  return term;
}
export function selectRows(rows, f, query) {
  const term = query.toLowerCase().trim();
  return rows.filter(
    (r) =>
      f.status.includes(r.status) &&
      (!term || searchable(r).includes(term)) &&
      (!f.approval || r.approval === "PENDING_DELETE") &&
      f.notified !== "None" &&
      f.usage !== "None" &&
      (f.notified === "All" || r.notified === (f.notified === "Yes")) &&
      (f.usage === "All" || r.usage === (f.usage === "Yes")) &&
      (!f.model || r.item === f.model) &&
      (!f.cycles || String(r.days) === f.cycles),
  );
}
const tone = ["danger", "warn", "ok", "neutral"];
const badge = (kind, label) =>
  '<span class="badge ' + kind + '">' + e(label) + "</span>";
const icon = (act, name, label, cls = "") =>
  '<button data-act="' +
  act +
  '" class="icon-only ' +
  cls +
  '" aria-label="' +
  label +
  '" title="' +
  label +
  '">' +
  ICONS[name] +
  "</button>";
function buttons(r, p, child) {
  if (r.archived)
    return p.senior
      ? icon("restore", "restore", "Restore Record", "primary")
      : "";
  return (
    '<div class="row-actions">' +
    (r.notified ? "" : icon("notify", "bell", "Mark as Notified", "info")) +
    icon("confirm", "check", "Confirm Done (Next Cycle)", "success") +
    (child ? "" : icon("edit", "edit", "Edit Record")) +
    (p.senior || p.role === "ADMIN_L"
      ? icon("archive", "trash", "Delete", "danger")
      : "") +
    (p.role === "ADMIN_A" ? icon("request", "flag", "Request Delete") : "") +
    '<button class="icon-only extra" data-act="more" title="Snooze, confirmation date and history" aria-label="More actions">•••</button></div>'
  );
}
const usage = (state) =>
  badge(
    state === "Mixed" ? "warn" : state ? "ok" : "neutral",
    state === "Mixed" ? state : state ? "TRUE" : "FALSE",
  );
function ordered(rows, f, p, paper) {
  const groups = new Map(),
    sort = paper ? "cid" : f.sort;
  for (const r of rows) {
    if (!groups.has(r.cid)) groups.set(r.cid, []);
    groups.get(r.cid).push(r);
  }
  const cmp = (a, b) =>
    (paper ? 1 : f.dir) *
    (typeof a[sort] === "number"
      ? a[sort] - b[sort]
      : collator.compare(String(a[sort]), String(b[sort])));
  const items = [...groups.values()];
  for (const group of items) if (group.length > 1) group.sort(cmp);
  items.sort((a, b) => cmp(a[0], b[0]));
  return items;
}
const collator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});
function head(f, p, paper) {
  const labels = {
    cid: "No.",
    name: "Name",
    ...(paper ? { remark: "Remark" } : {}),
    item: p.green ? "Phone Number" : "Filter / Service Name",
    ...(!p.green ? { usage: "Machine Usage" } : {}),
    last: "Last Changed Date",
    days: "Change Cycle (Days)",
    next: "Next Change Date",
    notify: "Notification Date",
    status: "Status",
    notified: "Notification Status",
  };
  return (
    "<thead><tr>" +
    Object.entries(labels)
      .map(
        ([k, v]) =>
          '<th class="' +
          (["name", "item"].includes(k) ? "col-left" : "") +
          '" data-sort="' +
          k +
          '">' +
          v +
          (!paper && f.sort === k ? (f.dir === 1 ? " ▲" : " ▼") : "") +
          "</th>",
      )
      .join("") +
    (!paper && p.canEdit ? "<th>Actions</th>" : "") +
    "</tr></thead>"
  );
}
function groupHTML(items, f, p, paper) {
  const r = items[0],
    many = items.length > 1,
    actions = !paper && p.canEdit,
    editable = actions && !r.archived;
  const title =
    '<div class="group-name-wrap">' +
    (many && !paper
      ? '<button type="button" class="group-toggle-icon" data-act="toggle" aria-label="Filters · ' +
        e(r.name) + '" aria-expanded="' + !f.collapsed.has(r.cid) + '">' +
        GROUP_CHEVRON_SVG + '</button><span class="group-label">'
      : "") +
    "<b>" +
    e(r.name) +
    "</b>" +
    (many ? badge("group-pill", items.length + " filters") : "") +
    (many && !paper ? "</span>" : "") +
    "</div>";
  const note = editable
    ? '<button class="remark-cell quick" data-act="note" title="Edit Remark">' +
      (e(r.remark) || "<span>+ Remark</span>") +
      "</button>"
    : '<div class="remark-cell">' + e(r.remark) + "</div>";
  const owner = paper ? title : title + note;
  const remark = paper
    ? '<td class="col-left print-remark">' + e(r.remark) + "</td>"
    : "";
  const attr = ' data-id="' + e(r.id) + '"';
  let html = "";
  if (many) {
    const counts = [0, 0, 0, 0];
    items.forEach((x) => counts[x.status]++);
    const summary = counts
      .map((n, i) =>
        n
          ? badge(
              tone[i],
              n + " " + ["Overdue", "Pending", "Normal", "Archived"][i],
            )
          : "",
      )
      .join("");
    html +=
      '<tr class="group-parent-row"' +
      attr +
      (paper ? ">" : ' data-act="toggle">') +
      '<td><b>' +
      e(r.cid) +
      '</b></td><td class="col-left">' +
      owner +
      "</td>" +
      remark +
      "<td></td>" +
      (p.green
        ? ""
        : "<td>" +
          usage(items.every((x) => x.usage === r.usage) ? r.usage : "Mixed") +
          "</td>") +
      '<td colspan="4"></td><td><div class="status-summary-wrap">' +
      summary +
      "</div></td><td></td>" +
      (actions
        ? '<td><div class="row-actions">' +
          (editable
            ? f.select
              ? '<button data-act="group" title="Select customer">Select all</button>'
              : icon("edit", "edit", "Edit Customer & All Filters")
            : "") +
          "</div></td>"
        : "") +
      "</tr>";
  }
  for (const row of items) {
    const label =
      row.snooze > p.today
        ? "Until " + row.snooze
        : row.notified
          ? "Notified"
          : "Unnotified";
    const contact = badge(row.notified ? "info" : "neutral", label);
    const highlight =
      p.highlight > 0 &&
      row.notified &&
      row.usage && !row.archived && !(row.snooze > p.today) && D.date(row.contact) &&
      D.add(row.contact, p.highlight) <= p.today;
    const pick =
      f.select && !paper && !row.archived
        ? '<input type="checkbox" data-pick="' +
          e(row.id) +
          '" aria-label="Select filter" ' +
          (f.selected.has(row.id) ? "checked" : "") +
          ">"
        : "";
    html +=
      '<tr data-id="' +
      e(row.id) +
      '" class="' +
      (many ? "group-child-row " : "") +
      ["overdue", "pending", "", "hidden-row"][row.status] +
      '"><td>' +
      pick +
      (many ? "" : "<b>" + e(row.cid) + "</b>") +
      '</td><td class="col-left">' +
      (many ? "" : owner) +
      "</td>" +
      (many && paper
        ? '<td class="print-remark">' +
          (row.remark !== r.remark ? e(row.remark) : "") +
          "</td>"
        : remark) +
      '<td class="col-left"><div class="' +
      (many ? "child-filter-label" : "item") +
      '">' +
      e(row.item) +
      "</div></td>" +
      (p.green ? "" : "<td>" + usage(row.usage) + "</td>") +
      '<td class="service-date">' +
      e(row.last) +
      "</td><td>" +
      e(row.days) +
      '</td><td class="service-date">' +
      row.next +
      '</td><td class="service-date">' +
      row.notify +
      "</td><td>" +
      badge(
        tone[row.status],
        D.statuses[row.status] + (row.late ? " (+" + row.late + "d)" : ""),
      ) +
      '</td><td class="' +
      (highlight ? "follow" : "") +
      '">' +
      (paper || p.previewReadOnly
        ? contact
        : '<button class="history" data-act="history" title="Contact history">' +
          contact +
          "</button>") +
      (row.contact
        ? "<small>" + e(row.contact) + " · " + e(row.by) + "</small>"
        : "") +
      "</td>" +
      (actions ? "<td>" + buttons(row, p, many) + "</td>" : "") +
      "</tr>";
  }
  return html;
}
function markup(rows, f, p, paper) {
  return (
    "<table>" +
    head(f, p, paper) +
    ordered(rows, f, p, paper)
      .map((items) => "<tbody>" + groupHTML(items, f, p, paper) + "</tbody>")
      .join("") +
    "</table>"
  );
}
// Keep live row nodes (focus, scroll and in-flight motion) for unaffected customers.
export function collapseControl(closed){
  $("collapse").dataset.closed=String(closed);
  const label=closed?"Expand All":"Collapse All";
  if($("collapseLabel").textContent!==label)$("collapseLabel").textContent=label;
}
// Keep the most recent detached group per row for backspacing and filter resets.
const detached=new WeakMap();
let pendingRows;
export function finishRows(){
  pendingRows?.();
}
export function paint(rows, f, p, prioritizeViewport=false) {
  pendingRows=null;
  const wrap = $("grid");
  if (!wrap.firstElementChild)
    wrap.innerHTML = '<table id="recordsTable"></table>';
  const table = wrap.firstElementChild;
  const header = head(f, p, false);
  if (table.signature !== header) {
    table.tHead?.remove();
    table.insertAdjacentHTML("afterbegin", header);
    table.signature = header;
  }
  const cache = new Map(Array.from(table.tBodies, (b) => [b.dataset.cid, b]));
  const groups = ordered(rows, f, p, false);
  let cursor = table.tHead.nextElementSibling;
  // On large expansions let the browser paint the first screen before laying
  // out the rest. The complete data set still drives selection, export and print.
  const split=prioritizeViewport && groups.length>cache.size+100;
  const tail=[];
  const shape=[p.canEdit,p.senior,p.green,p.role,p.highlight,p.today,f.select].join(":");
  function place(items) {
    const cid = String(items[0].cid);
    let body = cache.get(cid) || detached.get(items[0]);
    detached.delete(items[0]);
    const stable =
      body &&
      !f.select &&
      body.shape === shape &&
      body.items?.length === items.length &&
      items.every((item, i) => body.items[i] === item);
    const html = stable ? body.signature : groupHTML(items, f, p, false);
    if (!body) {
      body = document.createElement("tbody");
      body.dataset.cid = cid;
      body.className = "customer-group";
    }
    cache.delete(cid);
    body.items = items;
    body.shape = shape;
    if (body.signature !== html) {
      body.innerHTML = html;
      body.signature = html;
    }
    const collapsed = f.collapsed.has(cid) && items.length > 1;
    if (body.classList.contains("is-collapsed") !== collapsed) {
      body.classList.toggle("is-collapsed", collapsed);
      body.querySelector(".group-toggle-icon")?.setAttribute("aria-expanded", String(!collapsed));
    }
    if (body !== cursor) table.insertBefore(body, cursor);
    cursor = body.nextElementSibling;
  }
  for(let i=0;i<groups.length;i++){
    if(split && i>=24)tail.push(groups[i]);
    else place(groups[i]);
  }
  cache.forEach(b=>{
    if(b.items?.length && !f.select)detached.set(b.items[0],b);
    b.remove();
  });
  table.removeAttribute("aria-busy");
  if(split){
    table.setAttribute("aria-busy","true");
    // Defer creating DOM as well as layout. Yield between batches so the
    // first rows remain interactive. A newer paint cancels this generation.
    cursor=null;
    cache.clear();
    let index=0;
    const append=(all=false)=>{
      if(pendingRows!==flush)return;
      const end=all ? tail.length : Math.min(tail.length,index+32);
      while(index<end)place(tail[index++]);
      if(index<tail.length)requestAnimationFrame(()=>append());
      else{
        pendingRows=null;
        table.removeAttribute("aria-busy");
      }
    };
    const flush=()=>append(true);
    pendingRows=flush;
    requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>append())));
  }
  if (!groups.length)
    table.insertAdjacentHTML(
      "beforeend",
      '<tbody><tr><td colspan="11">No matching records</td></tr></tbody>',
    );
  $("collapse").hidden = !groups.some((g) => g.length > 1);
  collapseControl(groups.every(g=>g.length<2||f.collapsed.has(g[0].cid)));
  return groups.length;
}
export function printDialog(rows, p) {
  dialog(
    "Select Status to Print",
    D.statuses
      .map((x, i) =>
        i === 3 && !p.senior
          ? ""
          : check("s" + i, x, String(p.print || "0,1").split(",").includes(String(i))),
      )
      .join("") + '<p id="printCount" role="status"></p>',
    "Print Preview",
    (data) => {
      const selected = rows.filter((r) => data.has("s" + r.status));
      if (!selected.length) throw Error("No matching filters");
      preparePaper(rows, p, selected);
      $("paper").dataset.custom = "1";
      $("modal").close();
      window.print();
    },
  );
  const form = $("modal").querySelector("form");
  form.onchange = () => {
    const data = new FormData(form);
    const statuses=new Set([...data.keys()]);
    const matches = rows.filter(r => statuses.has("s" + r.status));
    const count = new Set(matches.map(r => r.cid)).size;
    $("printCount").textContent = count + (count === 1 ? " customer · " : " customers · ") +
      matches.length + (matches.length === 1 ? " filter" : " filters");
    form.querySelector("[type=submit]").disabled = !count;
  };
  form.onchange();
}

export function preparePaper(
  rows,
  p,
  selected = rows.filter((r) =>
    String(p.print || "0,1")
      .split(",")
      .includes(String(r.status)),
  ),
) {
  if (!selected.length) {
    $("paperMargins")?.remove();
    $("paper").textContent = "No matching filters";
    return;
  }
  const stamp = new Intl.DateTimeFormat("en-MY", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date());
  const service = p.service === "Test" ? "SAMPLE" : p.service;
  const values = totals(rows);
  const cards = [
    "Replacement Required",
    "Pending Notification",
    "Normal",
    "Total Active",
    "Pending Approval",
    "Max Overdue (Days)",
  ];
  const banner =
    '<div class="paper-brand"><img src="./logo.png" alt="">Filter Service Operations <span>' +
    e(p.actor) +
    '</span></div><div class="paper-summary">' +
    [3, 0, 1, 2, 4, 5]
      .map(
        (i) =>
          "<div>" +
          cards[i] +
          "<strong>" +
          String(values[i]).replace(/d$/, "") +
          "</strong></div>",
      )
      .join("") +
    "</div>";
  const report = $("paper");
  report.innerHTML =
    banner +
    markup(selected, defaults(), p, true) +
    "<footer><span>Printed By: " +
    e(p.actor) +
    " (" +
    e(p.email) +
    ")</span><span>" +
    e(service) +
    " &middot; " +
    e(stamp) +
    " MYT</span></footer>";
  const footer = report.querySelector("footer");
  // Chromium supports print margin boxes, including on the last partial page.
  let style = $("paperMargins");
  if (!style) {
    style = document.createElement("style");
    style.id = "paperMargins";
    document.head.append(style);
  }
  style.textContent = "";
  if ("CSSMarginRule" in window) {
    const literal = (s) => JSON.stringify(s.replace(/[\r\n\t]/g, " "));
    const [left, right] = Array.from(footer.children, (x) =>
      literal(x.textContent),
    );
    const format =
      "font:7.5pt Arial;color:#313641;border-top:0.5pt solid #97a0ae;vertical-align:top;padding-top:2mm;";
    style.textContent =
      "@page { @bottom-left {" +
      format +
      "content:" +
      left +
      "} @bottom-center {" +
      format +
      "content: counter(page) ' / ' counter(pages);text-align:center;width:12%} @bottom-right {" +
      format +
      "content:" +
      right +
      "} }";
    footer.remove();
  } else report.prepend(footer);
}
