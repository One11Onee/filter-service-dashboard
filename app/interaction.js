import { $, esc } from "./store.js";
import { CHEVRON_SVG, glyph } from "./icons.js";
import { motion, reveal, reduced, disclosure, setExpanded } from "./motion.js";
export {motion};
disclosure($("tools"),true);
// Only reposition groups visible near the viewport. Take all measurements before animating.
let ghost;
function fadingRows(body, viewport) {
  const rows = [...body.querySelectorAll(".group-child-row")];
  if (!rows.length || !rows[0].offsetHeight) return;
  const top = rows[0].getBoundingClientRect().top;
  const layer = document.createElement("div");
  layer.className = "leaving";
  layer.inert = true;
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText =
    "position:fixed;pointer-events:none;overflow:hidden;z-index:12;top:" +
    top +
    "px;left:" +
    viewport.left +
    "px;width:" +
    viewport.width +
    "px;height:" +
    Math.max(
      0,
      Math.min(viewport.bottom, rows.at(-1).getBoundingClientRect().bottom) -
        top,
    ) +
    "px";
  const copy = document.createElement("table");
  copy.id = "closingRows";
  const row = rows[0],
    rect = row.getBoundingClientRect();
  copy.style.cssText =
    "table-layout:fixed;width:" +
    rect.width +
    "px;margin-left:" +
    (rect.left - viewport.left) +
    "px";
  const cols = document.createElement("colgroup");
  for (const cell of row.cells) {
    const col = document.createElement("col");
    col.style.width = cell.getBoundingClientRect().width + "px";
    cols.append(col);
  }
  copy.append(cols);
  const group = copy.createTBody();
  for (const x of rows) group.append(x.cloneNode(true));
  layer.append(copy);
  document.body.append(layer);
  ghost = layer;
  const a = motion(
    layer,
    [
      { opacity: 1, clipPath: "inset(0 0 0 0)" },
      { opacity: 0, clipPath: "inset(0 0 100% 0)" },
    ],
    195,
  );
  if (a) a.onfinish = () => layer.remove();
  else layer.remove();
}
export function expand(groups, closed) {
  ghost?.remove();

  const wrap = $("grid"),
    bounds = wrap.getBoundingClientRect();
  const all = Array.from(wrap.querySelectorAll("tbody"));
  const tops = new Map();
  if (!reduced.matches)
    for (const body of all) {
      const y = body.getBoundingClientRect().top;
      if (y > bounds.bottom + 600) break;
      if (y >= bounds.top - 500) tops.set(body, y);
    }
  if (closed && !reduced.matches && groups.length === 1)
    fadingRows(groups[0], bounds);
  for (const body of groups) {
    body.classList.toggle("is-collapsed", closed);
    body
      .querySelector(".group-toggle-icon")
      ?.setAttribute("aria-expanded", String(!closed));
  }
  if (reduced.matches) return;
  for (const body of tops.keys())
    body.getAnimations().forEach((a) => a.cancel());
  const changes = Array.from(tops, ([body, old]) => [
    body,
    old - body.getBoundingClientRect().top,
  ]);
  for (const [body, dy] of changes)
    if (Math.abs(dy) > 0.5)
      motion(
        body,
        [{ transform: "translateY(" + dy + "px)" }, { transform: "none" }],
        closed ? 210 : 265,
      );
  if (!closed)
    for (const body of groups)
      if (tops.has(body)) {
        for (const row of body.querySelectorAll(".group-child-row")) {
          row.getAnimations().forEach((a) => a.cancel());
          motion(
            row,
            [
              { opacity: 0, transform: "translateY(-7px)" },
              { opacity: 1, transform: "none" },
            ],
            215,
          );
        }
      }
}
export function filters(f, p, refresh) {
  const controls = [
    [
      "status",
      "Status",
      [
        "Replacement Required (Red)",
        "Pending Notification (Yellow)",
        "Normal (White)",
        "Archived / Deleted",
      ].slice(0, p.senior ? 4 : 3),
      ["Replacement", "Pending", "Normal", "Archived"],
    ],
    [
      "notif",
      "Notified",
      ["Not Notified (FALSE)", "Already Notified (TRUE)"],
      ["No", "Yes"],
    ],
    [
      "usage",
      "Machine Usage",
      ["In Use (TRUE)", "Not In Use (FALSE)"],
      ["Yes", "No"],
    ],
  ];
  for (const [key, title, labels, names] of controls) {
    const host = $(key + "MultiSelect");
    host.hidden = key === "usage" && p.green;
    const field = key === "notif" ? "notified" : key;
    const all = labels.map((_, i) => i);
    const selected =
      key === "status"
        ? f.status
        : f[field] === "All"
          ? all
          : f[field] === "None"
            ? []
            : [names.indexOf(f[field])];
    if (host.dataset.length !== String(labels.length)) {
      host.dataset.length = labels.length;
      host.innerHTML =
        '<button class="multi-select-btn" aria-expanded="false">' + glyph({status:"status",notif:"notify",usage:"usageSwitch"}[key],"filter-icon",15) + '<span></span>' +
        CHEVRON_SVG +
        '</button><div class="multi-select-menu">' +
        ["Select All", ...labels]
          .map(
            (label, i) =>
              '<label class="multi-option"><input type="checkbox" value="' +
              (i - 1) +
              '">' +
              esc(label) +
              "</label>" +
              (i === 0 ? '<div class="multi-divider"></div>' : ""),
          )
          .join("") +
        "</div>";
      host.firstElementChild.onclick = () => {
        const opening = host.firstElementChild.getAttribute("aria-expanded")!=="true";
        closeMenus();
        if (opening) {
          host.classList.add("open");
          host.firstElementChild.setAttribute("aria-expanded", "true");
          host.lastElementChild.inert=false;
          reveal(host.lastElementChild,true,"menu");
        }
      };
    }
    const inputs = [...host.querySelectorAll("input")];
    inputs[0].checked = selected.length === all.length;
    inputs[0].indeterminate =
      selected.length > 0 && selected.length < all.length;
    inputs.slice(1).forEach((el, i) => (el.checked = selected.includes(i)));
    host.querySelector("span").textContent =
      title +
      ": " +
      (selected.length === all.length
        ? "All"
        : selected.length === 0
          ? "None"
          : key === "status" && selected.join() === "0,1,2"
            ? "Active"
            : selected.map((i) => names[i]).join(", "));
    host.onchange = (event) => {
      const values =
        event.target === inputs[0]
          ? event.target.checked
            ? all
            : []
          : all.filter((i) => inputs[i + 1].checked);
      f[field] =
        key === "status"
          ? values
          : values.length === all.length
            ? "All"
            : values.length
              ? names[values[0]]
              : "None";
      f.approval = false;
      f.selected.clear();
      refresh(host.firstElementChild);
    };
  }
}
function closeMenus() {
  document.querySelectorAll(".multi-select.open").forEach((el) => {
    if(el.lastElementChild.inert)return;
    el.lastElementChild.inert=true;
    el.firstElementChild.setAttribute("aria-expanded", "false");
    reveal(el.lastElementChild,false,"menu",()=>el.classList.remove("open"));
  });
}
document.addEventListener("click", (e) => {
  if (!e.target.closest(".multi-select")) closeMenus();
  if (!e.target.closest("summary")) setExpanded($("tools"),false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeMenus();
    setExpanded($("tools"),false);
  }
  if (
    ["Enter", " "].includes(e.key) &&
    e.target.matches(".kpi")
  ) {
    e.preventDefault();
    e.stopPropagation();
    e.target.click();
  }
});

// Capture before optimistic paint. Feedback signifies queued work, not a server receipt.
export function rowFeedback(ops) {
  if (reduced.matches || !ops.length) return;
  const type = ops[0].type;
  if (!["notify","confirm","archive","restore","request","snooze"].includes(type)) return;
  const ids = new Set(ops.map(x => String(x.id)));
  const grid = $("grid"), view = grid.getBoundingClientRect();
  const targets = [], moving = [];
  const rowFor = id => grid.querySelector('tr[data-id="'+CSS.escape(id)+'"]:not(.group-parent-row)');
  const collect = row => {
    if (!row || targets.length >= 16) return;
    const rect = row.getBoundingClientRect();
    if (rect.bottom <= view.top || rect.top >= view.bottom || !rect.height) return;
    const btn = row.querySelector('[data-act="'+type+'"]');
    targets.push({id:row.dataset.id, btn, box:btn?.getBoundingClientRect()});
    if (type === "archive") {
      let next = row;
      while (moving.length < 32) {
        next = next.nextElementSibling || next.parentElement.nextElementSibling?.firstElementChild;
        if (!next || next.tagName !== "TR") break;
        const top = next.getBoundingClientRect().top;
        if (top > view.bottom + rect.height*2) break;
        if (next.offsetHeight) moving.push({next, top});
      }
    }
  };
  if (ids.size === 1) collect(rowFor(ops[0].id));
  else for (const row of grid.querySelectorAll("tr[data-id]:not(.group-parent-row)")) {
    if (ids.has(row.dataset.id)) collect(row);
  }
  const scroll = grid.scrollTop;
  return () => {
    if (grid.scrollTop !== scroll || reduced.matches) return;
    for (const {next,top} of moving) {
      const node = next.isConnected ? next : next.dataset.id && rowFor(next.dataset.id);
      if (!node || !node.offsetHeight) continue;
      const dy = top - node.getBoundingClientRect().top;
      if (dy > 1 && dy < 300)
        motion(node,[{transform:"translateY("+dy+"px)"},{transform:"none"}],280);
    }
    for (const {id,btn,box} of targets) {
      const row = rowFor(id);
      const color = type==="archive" ? "#ff453a" : type==="confirm" ? "#30d158" : "#0a84ff";
      if (row) motion(row,[{boxShadow:"inset 4px 0 "+color+",inset 0 0 0 160px "+color+"25"},{boxShadow:"inset 0 0 transparent"}],560);
      if (!btn || !box.width || box.left < view.left || box.right > view.right) continue;
      const badge = document.createElement("span");
      badge.inert = true;
      badge.setAttribute("aria-hidden","true");
      badge.className = "action-feedback";
      Object.assign(badge.style,{left:box.left+"px",top:box.top+"px",width:box.width+"px",height:box.height+"px",background:color});
      badge.append(btn.querySelector("svg")?.cloneNode(true) || document.createTextNode(""));
      document.body.append(badge);
      const a = motion(badge, type==="archive" ?
        [{transform:"scale(1)"},{transform:"translateY(-5px) rotate(-12deg) scale(1.12)",offset:.45},{transform:"translateY(8px) scale(.25)",opacity:0}] :
        [{transform:"scale(.78)"},{transform:"scale(1.19) rotate(-7deg)",offset:.34},{transform:"scale(1)",offset:.72,opacity:1},{opacity:0}],390);
      if (a) a.onfinish = a.oncancel = () => badge.remove();
      else badge.remove();
    }
  };
}
