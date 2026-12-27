import { CHECK_PATH } from "./icons.js";
export function keyboardOrigin(){anchor=null}
let anchor, returnGhost, fly;
const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const paths = {
  health: "M3 12h4l3-8 4 16 3-8h4",
  usage: "M5 19v-6m7 6V5m7 14V9",
  users:
    "M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 20v-1c0-6 14-6 14 0v1M16 5a3 3 0 0 1 0 6m2 3c3 1 4 3 4 6",
  filter: "M5 5h14l-5 7v6l-4 2v-8z",
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  back: "M15 5l-7 7 7 7",
  archive: "M3 4h18v4H3zM5 8v12h14V8M10 12h4",
  add: "M12 4v16M4 12h16",
  close: "M6 6l12 12M18 6L6 18",
  done: CHECK_PATH,
  clock: "M12 3a9 9 0 1 0 .01 0M12 7v5l4 2",
  edit: "M4 20l1-5L17 3l4 4L9 19zM14 6l4 4",
  date: "M4 6h16v15H4zM4 10h16M8 3v5M16 3v5M9 15l2 2 4-4",
  panel:
    "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2",
  print: "M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1",
  select: CHECK_PATH,
  remove: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  undo: "M9 5l-6 6 6 6M3 11h11q7 0 7 8",
  fold: "M4 4h16v16H4zM4 10h16",
  notice: "M12 3a9 9 0 1 0 .01 0M12 11v5m0-9v.3",
  more: "M5 12h.2M12 12h.2M19 12h.2",
  notify: "M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 2 4 0",
};
function decorate(el) {
  if (el.closest(".ip") || el.querySelector("svg")) return;
  if (el.matches("#tools summary")) {
    el.textContent = "";
    el.dataset.symbol = "more";
  }
  let k = el.dataset.symbol || el.dataset.next || el.dataset.act || el.id;
  let name = el.textContent.trim().toLowerCase();
  let key = name.startsWith("it panel")
    ? "panel"
    : name === "cancel"
      ? "close"
      : {
          approve: "done",
          reject: "close",
          another: "add",
          filters: "panel",
          updates: "notice",
          snooze: "clock",
          confirm: "date",
          group: "select",
        }[k] || k;
  if (!Object.hasOwn(paths, key))
    key =
      Object.keys(paths).find((s) => name.startsWith(s)) ||
      (/snooze/.test(name)
        ? "clock"
        : /activity|audit/.test(name)
          ? "history"
          : /confirm/.test(name)
            ? "date"
            : /delete/.test(name)
              ? "remove"
              : el.matches("h3")
                ? "edit"
                : el.type === "submit"
                  ? "done"
                  : "");
  if (!key || !Object.hasOwn(paths, key)) return;
  if (k === "snooze") el.textContent = "Snooze";
  if (k === "close" || k === "more" || k === "another")
    el.textContent = k === "another" ? "Add Filter" : "";
  el.insertAdjacentHTML(
    "afterbegin",
    '<svg class="glyph" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
      (key === "more" ? 3.5 : 1.8) +
      '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      paths[key] +
      '"/></svg>',
  );
}
function enhance() {
  document
    .querySelectorAll(
      "#modal h3,#modal button,#bulk button,#panel,#select,#printQuick,#tools summary,#tools button,#island button,[data-act=more],[data-act=group]",
    )
    .forEach(decorate);
}
const observer = new MutationObserver((records) => {
  for (const rec of records)
    for (const n of rec.addedNodes)
      if (n.nodeType === 1) {
        if (
          n.matches(
            "#bulk button,#modal button,#island button,[data-act=more],[data-act=group]",
          )
        )
          decorate(n);
        n.querySelectorAll(
          "#modal button,#modal h3,[data-act=more],[data-act=group]",
        ).forEach(decorate);
      }
});
observer.observe(document.body, { subtree: true, childList: true });
enhance();
document.addEventListener(
  "click",
  (e) => {
    const b = e.target.closest("button,summary");
    if (!b) return;
    if (b.closest("dialog")) {
      if (b.dataset.next && anchor) anchor.sub = b.getBoundingClientRect();
      return;
    }
    const el = b.closest("#tools")
      ? document.querySelector("#tools summary")
      : b;
    anchor = {
      el,
      rect: el.getBoundingClientRect(),
      id: el.closest("[data-id]")?.dataset.id,
      act: el.dataset.act,
    };
  },
  true,
);
function dest(r, entry = false) {
  let b = anchor?.el;
  if (b && !b.isConnected && anchor.id && anchor.act)
    b = document.querySelector(
      '[data-id="' +
        CSS.escape(anchor.id) +
        '"] [data-act="' +
        CSS.escape(anchor.act) +
        '"]',
    );
  let t = b?.getBoundingClientRect();
  if (!t?.width) t = anchor?.rect;
  if (entry && anchor?.sub) {
    t = anchor.sub;
    delete anchor.sub;
  }
  if (!t?.width) return "scale(.94)";
  return (
    "translate(" +
    (t.x + t.width / 2 - r.x - r.width / 2) +
    "px," +
    (t.y + t.height / 2 - r.y - r.height / 2) +
    "px) scale(" +
    Math.min(1, t.width / r.width) +
    "," +
    Math.min(1, Math.max(16, t.height) / r.height) +
    ")"
  );
}
const modal=document.getElementById("modal");
const shield=document.createElement("div");
shield.id="modalShield";
modal.after(shield);
shield.onclick=()=>modal.click();
function focusables(){
  return [...modal.querySelectorAll('button,input,summary,select,textarea,a[href],[tabindex]')].filter(el=>
    !el.disabled && el.tabIndex>=0 && el.getClientRects().length && !el.closest("[inert]"));
}
document.addEventListener("focusin",ev=>{
  if(modal.open && !modal.contains(ev.target)) (focusables()[0]||modal).focus({preventScroll:true});
},true);
document.addEventListener("keydown",ev=>{
  if(!modal.open || ev.defaultPrevented)return;
  if(ev.key==="Escape"){
    ev.preventDefault();
    if(!ev.repeat)modal.dispatchEvent(new Event("cancel",{cancelable:true}));
  }
  if(ev.key==="Tab"){
    const list=focusables();
    const edge=ev.shiftKey?list[0]:list.at(-1);
    if(document.activeElement===edge||!list.includes(document.activeElement)){
      ev.preventDefault();
      (ev.shiftKey?list.at(-1):list[0])?.focus();
    }
  }
});
export function launch(d) {
  returnGhost?.remove();
  if (!d.open) fly?.cancel();
  d.querySelectorAll("button,h3,summary[data-symbol]").forEach(decorate);
  if (d.open) {
    d.querySelector("h3").id="dialogTitle";
    if (!quiet())
      d.firstElementChild.animate([{ opacity: 0.3 }, { opacity: 1 }], {
        duration: 150,
      });
    return;
  }
  // A native modal makes the entire records table inert on each open.
  // Use a fixed shield and contain keyboard focus without restyling every cell.
  d.setAttribute("aria-modal","true");
  d.querySelector("h3").id="dialogTitle";
  d.setAttribute("aria-labelledby","dialogTitle");
  d.show();
  d.scrollTop = 0;
  if (quiet()) return;
  let r = d.getBoundingClientRect();
  fly = d.animate(
    [
      {
        transform: dest(r, true),
        opacity: 0.35,
        easing: "cubic-bezier(.2,.76,.22,1)",
      },
      { transform: "scale(1.008)", opacity: 1, offset: 0.78 },
      { transform: "none", opacity: 1 },
    ],
    { duration: 295 },
  );
  d.firstElementChild.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: 165,
    delay: 48,
    fill: "backwards",
  });
}
export function closeAnimated(d) {
  if (!d.open) return;
  const from = getComputedStyle(d).transform;
  fly?.cancel();
  const r = d.getBoundingClientRect(),
    to = dest(r);
  if (!quiet()) {
    const g = (returnGhost = d.cloneNode(false));
    g.removeAttribute("aria-modal");g.removeAttribute("aria-labelledby");
    // Keep only the visible panel during the return animation.
    const current=d.querySelector(".ip-scroll");
    if(current){
      const f=document.createElement("form");
      f.append(d.querySelector(".heading").cloneNode(true));
      const ip=document.createElement("div");ip.className="ip";
      const scroll=current.cloneNode(false);
      scroll.append(current.querySelector("[data-page]:not([hidden])")?.cloneNode(true)||document.createElement("div"));
      ip.append(scroll);f.append(ip);g.append(f);
    }else g.append(d.firstElementChild.cloneNode(true));
    g.inert = true;
    g.classList.add("returning");
    g.setAttribute("aria-hidden", "true");
    for (const el of [g, ...g.querySelectorAll("[id]")])
      el.removeAttribute("id");
    Object.assign(g.style, {
      position: "fixed",
      margin: "0",
      inset: "auto",
      left: r.x + "px",
      top: r.y + "px",
      width: r.width + "px",
      height: r.height + "px",
      zIndex: 99999,
      pointerEvents: "none",
    });
    document.body.append(g);
    g.scrollTop = d.scrollTop;
    if(current)g.querySelector(".ip-scroll").scrollTop=current.scrollTop;
    g.firstElementChild.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 130,
      fill: "forwards",
    });
    g.animate(
      [
        { transform: from, opacity: 1 },
        { transform: to, opacity: 0 },
      ],
      { duration: 245, easing: "cubic-bezier(.42,0,.22,1)", fill: "forwards" },
    ).onfinish = () => g.remove();
  }
  d.close();
  if (anchor?.el.isConnected) anchor.el.focus({ preventScroll: true });
}
