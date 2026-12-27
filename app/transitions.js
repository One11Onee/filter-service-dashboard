import { paths, glyph } from "./icons.js";
export function keyboardOrigin(){anchor=null}
let anchor, returnGhost, fly;
const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function decorate(el) {
  if (el.closest(".ip") || el.querySelector("svg")) return;
  if (el.matches("#tools summary")) {
    el.textContent = "";
    el.dataset.symbol = "more";
  }
  let k = el.dataset.symbol || el.dataset.next || el.dataset.act || el.id;
  let name = el.textContent.trim().toLowerCase();
  if(el.matches("h3") && el.closest("form")?.querySelector(".action-sheet"))return;
  let key = name==="audit log"?"audit":name.startsWith("it panel")
    ? "panel"
    : name === "cancel"
      ? "close"
      : {
          approve: "done", archive:"remove", request:"flag",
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
  if (k === "snooze" && !el.dataset.next) el.textContent = "Snooze";
  if (k === "close" || k === "more" || k === "another")
    el.textContent = k === "another" ? "Add Filter" : "";
  el.insertAdjacentHTML("afterbegin",glyph(key,"glyph"));
}
function enhance() {
  document
    .querySelectorAll(
      "#modal h3,#modal button,#bulk button,#audit,#theme,#add,#refresh,#logout,#panel,#collapse,#reset,#select,#printQuick,#tools summary,#tools button,#island button,[data-act=more],[data-act=group]",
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
