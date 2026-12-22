import { $, esc } from "./store.js";
import { CHEVRON_SVG } from "./icons.js";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const ease = "cubic-bezier(.22,.8,.2,1)";
export function motion(node, frames, ms = 220) {
  if (!node || reduced.matches) return;
  return node.animate(frames, { duration: ms, easing: ease });
}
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
      .querySelector(".group-parent-row")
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
        '<button class="multi-select-btn" aria-expanded="false"><span></span>' +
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
        const opening = !host.classList.contains("open");
        closeMenus();
        if (opening) {
          host.classList.add("open");
          host.firstElementChild.setAttribute("aria-expanded", "true");
          motion(
            host.lastElementChild,
            [
              { opacity: 0, transform: "translateY(-4px) scale(.98)" },
              { opacity: 1, transform: "none" },
            ],
            170,
          );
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
      refresh();
    };
  }
}
function closeMenus() {
  document.querySelectorAll(".multi-select.open").forEach((el) => {
    el.classList.remove("open");
    el.firstElementChild.setAttribute("aria-expanded", "false");
  });
}
document.addEventListener("click", (e) => {
  if (!e.target.closest(".multi-select")) closeMenus();
  if (!e.target.closest("summary")) $("tools").open = false;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeMenus();
    $("tools").open = false;
  }
  if (
    ["Enter", " "].includes(e.key) &&
    e.target.matches(".kpi,.group-parent-row")
  ) {
    e.preventDefault();
    e.stopPropagation();
    e.target.click();
  }
});
