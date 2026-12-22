import { esc as e, $, localDay } from "./store.js";
import { dialog, input, check, options, table } from "./ui.js";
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
export function history(events) {
  dialog(
    "Activity",
    table(
      ["Time (MY)", "Filter ID", "Action", "By", "Source"],
      events.map((x) => [x.time, x.id, x.type, x.actor, x.source]),
    ),
  );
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
  dialog(
    r.name,
    Object.entries(actions)
      .map(
        ([k, v]) =>
          '<button class="menu" data-next="' + k + '">' + v + "</button>",
      )
      .join(""),
  );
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
export function operate(type, rows, save) {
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
  const date = type === "date" || type === "snooze" || type === "confirm";
  dialog(
    {
      date: "Confirm replacement",
      snooze: "Snooze until",
      confirm: "Confirm replacement",
    }[type] || type + " filter?",
    "<p>" +
      rows.length +
      " filters · " +
      new Set(rows.map((r) => r.cid)).size +
      " customers</p>" +
      (date
        ? input(
            "date",
            "Date",
            type === "snooze" ? D.add(today, 1) : today,
            "date",
            type === "snooze"
              ? 'min="' + D.add(today, 1) + '" required'
              : 'max="' + today + '" required',
          )
        : input("reason", "Reason", "", "text", "required")),
    "Confirm",
    (d) => run(d.get("date"), d.get("reason")),
  );
}
