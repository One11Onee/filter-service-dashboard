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
export function metrics(rows, f) {
  const live = rows.filter(active),
    n = [0, 1, 2].map(
      (s) => live.filter((r) => r.usage && r.status === s).length,
    );
  n.push(
    live.length,
    live.filter((r) => r.approval === "PENDING_DELETE").length,
    Math.max(0, ...live.filter((r) => r.usage).map((r) => r.late)) + "d",
  );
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
export function selectRows(rows, f, query) {
  const term = query.toLowerCase().trim();
  return rows.filter(
    (r) =>
      f.status.includes(r.status) &&
      (!term ||
        [r.name, r.remark, r.item, r.cid]
          .join(" ")
          .toLowerCase()
          .includes(term)) &&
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
      ? '<span class="group-toggle-icon">' + GROUP_CHEVRON_SVG + "</span>"
      : "") +
    "<b>" +
    e(r.name) +
    "</b>" +
    (many ? badge("group-pill", items.length + " filters") : "") +
    "</div>";
  const note = editable
    ? '<button class="remark-cell quick" data-act="note" title="Edit Remark">' +
      (e(r.remark) || "<span>+ Remark</span>") +
      "</button>"
    : '<div class="remark-cell">' + e(r.remark) + "</div>";
  const owner = title + note;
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
      ' data-act="toggle" tabindex="0" aria-expanded="' +
      !f.collapsed.has(r.cid) +
      '"><td><b>' +
      e(r.cid) +
      '</b></td><td class="col-left">' +
      owner +
      "</td><td></td>" +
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
      row.contact &&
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
      '</td><td class="col-left"><div class="' +
      (many ? "child-filter-label" : "item") +
      '">' +
      e(row.item) +
      "</div></td>" +
      (p.green ? "" : "<td>" + usage(row.usage) + "</td>") +
      "<td>" +
      e(row.last) +
      "</td><td>" +
      e(row.days) +
      "</td><td>" +
      row.next +
      "</td><td>" +
      row.notify +
      "</td><td>" +
      badge(
        tone[row.status],
        D.statuses[row.status] + (row.late ? " (+" + row.late + "d)" : ""),
      ) +
      '</td><td class="' +
      (highlight ? "follow" : "") +
      '">' +
      (paper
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
export function paint(rows, f, p) {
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
  for (const items of groups) {
    const cid = items[0].cid;
    let body = cache.get(cid);
    const shape = [
      p.canEdit,
      p.senior,
      p.green,
      p.role,
      p.highlight,
      p.today,
      f.select,
    ].join(":");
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
    body.classList.toggle(
      "is-collapsed",
      f.collapsed.has(cid) && items.length > 1,
    );
    if (body !== cursor) table.insertBefore(body, cursor);
    cursor = body.nextElementSibling;
  }
  cache.forEach((b) => b.remove());
  if (!groups.length)
    table.insertAdjacentHTML(
      "beforeend",
      '<tbody><tr><td colspan="11">No matching records</td></tr></tbody>',
    );
  $("collapse").hidden = !groups.some((g) => g.length > 1);
  $("collapse").textContent = groups
    .filter((g) => g.length > 1)
    .every((g) => f.collapsed.has(g[0].cid))
    ? "Expand All"
    : "Collapse All";
  return groups.length;
}
export function printDialog(rows, p) {
  dialog(
    "Select Status to Print",
    D.statuses
      .map((x, i) =>
        i === 3 && !p.senior
          ? ""
          : check("s" + i, x, p.print.split(",").includes(String(i))),
      )
      .join(""),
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
    $("paper").textContent = "No matching filters";
    return;
  }
  $("paper").innerHTML =
    "<h3>" +
    e(p.service) +
    " · " +
    p.today +
    " · " +
    selected.length +
    " filters</h3>" +
    markup(selected, defaults(), p, true) +
    "<footer>Printed by " +
    e(p.actor) +
    " · " +
    e(p.email) +
    "</footer>";
}
