import { esc as e, $, localDay } from "./store.js";
import { dialog, input, check, options, table } from "./ui.js";
import { motion } from "./motion.js";
import { shortcuts } from "./calendar.js";
import D from "./domain.js";
export function edit(all, p, save, r, note = false) {
  const group = r ? all.filter((x) => x.cid === r.cid && !x.archived) : [];
  const cid = r?.cid || "C" + crypto.randomUUID();
  const form = (x) =>
    '<fieldset class="filter-bind-card" data-id="' +
    e(x?.id || "") +
    '">' +
    input(
      "item",
      p.green ? "Phone number" : "Filter / Service Name *",
      x?.item || "",
      "text",
      p.green ? "" : 'list="models" required',
    ) +
    input(
      "days",
      "Change Cycle (Days) *",
      x?.days || 180,
      "number",
      'min="1" max="36500" list="cycles" required',
    ) +
    input(
      "last",
      "Last Changed Date *",
      x?.last || localDay(),
      "date",
      "required",
    ) +
    (p.green ? "" : check("usage", "Machine Usage", x?.usage ?? true)) +
    (x ? "" : '<button type="button" data-remove>Remove</button>') +
    "</fieldset>";
  const body =
    (note
      ? ""
      : input(
          "name",
          "Name *",
          r?.name || "",
          "text",
          'required maxlength="250"',
        )) +
    '<label>Remark (Customer)<textarea maxlength="4000" name="remark">' +
    e(r?.remark) +
    "</textarea></label>" +
    (note
      ? ""
      : '<datalist id="models">' +
        options(p.options.redFilter) +
        '</datalist><datalist id="cycles">' +
        options(p.options.cycles) +
        '</datalist><div id="cards">' +
        (group.length ? group.map(form).join("") : form()) +
        "</div>" +
        (p.green
          ? ""
          : '<button type="button" id="another">+ Add Filter</button>'));
  dialog(
    note ? r.name : r ? "Edit Record" : "Add New Record",
    body,
    "Done",
    async (data) => {
      const shared = { remark: data.get("remark").trim() };
      if (!note) shared.name = data.get("name").trim();
      const ops = [];
      function stage(old, values) {
        if (old) {
          const diff = Object.fromEntries(
            Object.entries(values).filter(([k, v]) => old[k] !== v),
          );
          if (Object.keys(diff).length)
            ops.push({ type: "update", id: old.id, base: old, values: diff });
        } else ops.push({ type: "create", cid, values });
      }
      if (note) group.forEach((x) => stage(x, shared));
      else {
        const cards = [...$("cards").children];
        if (!cards.length) throw Error("Add at least one record");
        for (const card of cards) {
          const get = (k) => card.querySelector('[name="' + k + '"]');
          stage(
            group.find((x) => x.id === card.dataset.id),
            {
              ...shared,
              item: get("item").value.trim(),
              last: get("last").value,
              days: Number(get("days").value),
              usage: p.green || get("usage").checked,
            },
          );
        }
      }
      if (ops.length) await save(ops);
    },
  );
  if (!note) {
    const first = $("cards").querySelector("[data-remove]");
    if (!r && first) first.remove();
    $("modal").querySelector("[name=name]").focus({ preventScroll: true });
    if ($("another"))
      $("another").onclick = () =>
        $("cards").insertAdjacentHTML("beforeend", form());
    $("cards").onclick = (ev) => {
      if (ev.target.hasAttribute("data-remove"))
        ev.target.closest("fieldset").remove();
    };
    $("cards").onchange = (ev) => {
      const cycle = p.options.filterCycles[ev.target.value];
      if (ev.target.name === "item" && cycle)
        ev.target.closest("fieldset").querySelector("[name=days]").value =
          cycle;
    };
  }
}
function historyContent(events,row) {
  if (row) events = events.filter(x => String(x.id) === String(row.id) &&
    ["notify","snooze","confirm","undo","restore"].includes(x.type));
  return (row ? "<p>" + e(row.name) + " · " + e(row.item) + " · #" + e(row.id) +
      (row.contact ? "<br>Last notified " + e(row.contact) + " · " + e(row.by || "—") : "") +
      (row.snooze ? "<br>Snooze until " + e(row.snooze) : "") +
      "</p><small>Saved contacts for this filter in the latest 60 customer events.</small>" : "") +
    (events.length ? table(
      row?["Time (MY)", "Filter ID", "Action", "By", "Source"]:
        ["Time (MY)","Customer No.","Customer","Filter ID","Action","By","Role","Reason","Source"],
      events.map((x) => row?[x.time,x.id,x.type,x.actor,x.source]:
        [x.time,x.cid||"—",x.name||"—",x.id,x.type,x.actor,x.role||"—",x.reason||"—",x.source]),
    ) : "<p>No matching activity.</p>");
}
export function history(read,row,cached=null){
  dialog(row?"Contact history":"Audit Log",
    '<div class="activity-view"><div role="status" aria-live="polite"></div><div class="activity-content"></div></div>');
  const host=$("modal").querySelector(".activity-view");
  const status=host.firstElementChild,content=host.lastElementChild;
  const active=()=>host.isConnected&&$("modal").open;
  let html="", latest=[], loading=false;
  const tools=document.createElement("div");
  if(!row){
    tools.className="audit-tools";
    tools.innerHTML='<input type="search" placeholder="Search activity" aria-label="Search activity"><select aria-label="Filter by action"><option value="">All actions</option></select><button type="button">Refresh</button><small role="status"></small>';
    host.insertBefore(tools,content);
    tools.oninput=()=>render(latest);
    tools.querySelector("button").onclick=sync;
  }
  function render(events){
    if(!row){
      const select=tools.querySelector("select"), action=select.value;
      if(latest!==events){
        latest=events;
        const actions=new Set(events.map(x=>x.type).filter(Boolean));
        if(action)actions.add(action);
        select.replaceChildren(new Option("All actions",""),...Array.from(actions).sort().map(a=>new Option(a,a)));
        select.value=action;
      }
      const q=tools.querySelector("input").value.trim().toLowerCase();
      events=events.filter(x=>(!action||x.type===action)&&
        (!q||[x.time,x.actor,x.role,x.cid,x.id,x.type,x.source,x.reason,x.name].join(" ").toLowerCase().includes(q)));
      tools.querySelector("small").textContent=events.length+" of "+latest.length;
    }
    const next=historyContent(events,row);
    if(next===html)return;
    const top=content.querySelector(".scroll")?.scrollTop||0;
    content.innerHTML=html=next;
    const sc=content.querySelector(".scroll");
    if(sc)sc.scrollTop=top;
    motion(content,[{opacity:.45,transform:"translateY(3px)"},{opacity:1,transform:"none"}],170);
  }
  async function sync(){
    if(!active()||loading)return;
    loading=true;
    host.setAttribute("aria-busy","true");
    status.innerHTML='<span class="ios-spinner" aria-hidden="true"></span>'+(html?"Updating…":"Loading activity…");
    try{
      const events=await read();
      if(!active())return;
      if(!Array.isArray(events))throw Error("Missing events");
      render(events);
      status.replaceChildren();
    }catch{
      if(!active())return;
      status.textContent=html?"Showing earlier activity. Refresh failed.":"Couldn’t load activity.";
      const retry=document.createElement("button");
      retry.type="button";retry.textContent="Retry";retry.onclick=sync;status.append(retry);
    }finally{loading=false;if(active())host.setAttribute("aria-busy","false")}
  }
  if(cached)render(cached);
  sync();
}
export function actionMenu(r, p, act) {
  const actions = {
    edit: "Edit customer",
    date: "Confirm on another date",
    snooze: "Snooze…",
    history: "Contact history",
  };
  if (r.approval === "PENDING_DELETE" && p.senior)
    Object.assign(actions, {
      approve: "Approve deletion",
      reject: "Reject request",
    });
  else if (p.senior || p.role === "ADMIN_L") actions.archive = "Archive filter";
  else if (p.role === "ADMIN_A") actions.request = "Request deletion";
  if(p.role==="IT" && !r.archived && r.approval!=="PENDING_DELETE")actions.request="Request deletion";
  const section=(title,keys,tone="")=>{
    const buttons=keys.filter(k=>actions[k]).map(k=>
      '<button type="button" class="menu" data-next="'+k+'">'+e(actions[k])+'</button>').join("");
    return buttons?'<section class="action-set '+tone+'"><h4>'+title+'</h4>'+buttons+'</section>':"";
  };
  dialog(r.name,'<div class="action-sheet"><div class="action-context">'+e(r.item)+' · #'+e(r.id)+'</div>'+
    section("Follow-up",["snooze","date"],"featured")+
    section("Record",["history","edit"])+
    section("Deletion request",["reject","approve"])+
    section("Manage",["archive","request"],"destructive")+"</div>");
  $("modal")
    .querySelectorAll("[data-next]")
    .forEach(
      (b) =>
        (b.onclick = (ev) => {
          ev.preventDefault();
          $("modal").close();
          Promise.resolve(act(b.dataset.next, r)).then(() => {
            const header = $("modal").querySelector(".modal-header");
            if (!$("modal").open || !header || b.dataset.next === "edit")
              return;
            const back = document.createElement("button");
            back.type = "button";
            back.dataset.symbol = "back";
            back.textContent = "Back";
            back.onclick = () => actionMenu(r, p, act);
            header.prepend(back);
          });
        }),
    );
}
export function operate(type, rows, save, calendar) {
  if (rows.length > 200) throw Error("Select up to 200 filters. Nothing changed.");
  if (!rows.length) throw Error("Select at least one filter");
  const today = localDay();
  const run = (date, reason = "") =>
    save(
      rows.map((r) => ({
        type: type === "date" ? "confirm" : type,
        id: r.id,
        base: r,
        date,
        reason,
      })),
    );
  if (type === "notify" || (type === "confirm" && rows.length === 1))
    return run(today);
  const count = new Set(rows.map(r => r.cid)).size;
  const choices = type === "snooze" ? shortcuts(today, calendar) : null;
  const date = type === "date" || type === "snooze" || type === "confirm";
  dialog(
    {
      date: "Confirm replacement",
      snooze: "Snooze until",
      confirm: "Confirm replacement",
      archive: "Delete filter?", request: "Request deletion?", restore: "Restore filter?",
    }[type] || type + " filter?",
    "<p>" +
      rows.length +
      (rows.length === 1 ? " filter · " : " filters · ") + count +
      (count === 1 ? " customer</p>" : " customers</p>") +
      (choices ? '<div class="quick-days">' + choices.dates.map(([name,day]) =>
        '<button type="button" data-day="' + day + '">' + name + '<small>' + day + '</small></button>'
      ).join("") + "</div><p>Saturday mornings count. " +
        (choices.provisional ? "Selangor holidays not fully synced. Check the date. " : "") +
        "Snoozing does not contact the customer.</p>" : "") +
      (date
        ? input(
            "date",
            choices ? "Choose date" : "Date",
            type === "snooze" ? D.add(today, 1) : today,
            "date",
            type === "snooze"
              ? 'min="' + D.add(today, 1) + '" required'
              : 'max="' + today + '" required',
          )
        : input("reason", "Reason (optional)", "", "text", 'maxlength="400"')),
    type === "archive" ? "Delete" : "Confirm",
    (d) => run(d.get("date"), d.get("reason")),
  );
  if (type === "archive") $("modal").querySelector("[type=submit]").className = "danger";
  if (choices) {
    const date = $("modal").querySelector("[name=date]");
    const buttons = $("modal").querySelectorAll("[data-day]");
    date.oninput = () => buttons.forEach(b => b.setAttribute("aria-pressed", b.dataset.day === date.value));
    buttons.forEach(b => b.onclick = () => {
      date.value = b.dataset.day;
      date.dispatchEvent(new Event("input", { bubbles: true }));
    });
    date.oninput();
  }
}
