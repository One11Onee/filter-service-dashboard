// Single source for Apps Script, the browser view and the disconnected simulator.
var Domain = (function () {
  const statuses = [
    "REPLACEMENT REQUIRED",
    "Pending Notification",
    "Normal",
    "Archived",
  ];
  const iso = (d) => d.toISOString().slice(0, 10);
  function check(ok, message) {
    if (!ok) throw Error(message);
  }
  function date(s) {
    return (
      /^\d{4}-\d\d-\d\d$/.test(s) &&
      !isNaN(Date.parse(s)) &&
      iso(new Date(s)) === s
    );
  }
  function add(s, n) {
    return iso(new Date(Date.parse(s) + 86400000 * n));
  }
  function due(r) {
    if (!date(r.last) || !(r.days > 0 && r.days <= 36500)) return "";
    const d = add(r.last, r.days),
      w = new Date(d).getUTCDay();
    return add(d, w === 0 ? -2 : w === 6 ? -1 : 0);
  }
  function view(r, today) {
    const next = due(r),
      notify = next ? add(next, -14) : "";
    const status = r.archived
      ? 3
      : !next || today < notify
        ? 2
        : today > next
          ? 0
          : 1;
    return {
      ...r,
      next,
      notify,
      status,
      late:
        status === 0 ? (Date.parse(today) - Date.parse(next)) / 86400000 : 0,
    };
  }
  const fields = [
    "name",
    "remark",
    "item",
    "last",
    "days",
    "usage",
    "notified",
    "contact",
    "by",
    "snooze",
    "archived",
    "approval",
  ];
  const edit = ["name", "remark", "item", "last", "days", "usage"];
  function apply(rows, ops, ctx) {
    const { today, actor, senior, role } = ctx;
    const map = new Map(rows.map((r) => [String(r.id), { ...r }]));
    let max = Math.max(0, ...rows.map((r) => Number(r.id) || 0));
    const changes = [],
      newGroups = new Map();
    let nextNo = Math.max(ctx.maxCustomerNo || 0, ...rows.map((r) => Number(r.cid) || 0));
    check(
      Array.isArray(ops) && ops.length > 0 && ops.length <= 200,
      "Select 1–200 records",
    );
    for (const op of ops) {
      const { type, values = {}, base = {} } = op;
      if (type === "reverse") continue;
      const fresh = type === "create";
      const id = String(fresh ? ++max : op.id);
      const old = map.get(id);
      check(fresh || old, "Missing filter " + id);
      let cid = op.cid;
      if (fresh) {
        if (!cid || String(cid).startsWith("C")) {
          const tmp = cid || id;
          if (!newGroups.has(tmp)) newGroups.set(tmp, String(++nextNo));
          cid = newGroups.get(tmp);
        } else
          check(
            rows.some((x) => x.cid === cid && !x.archived),
            "Unknown customer",
          );
      }
      const r = fresh
        ? {
            id,
            cid,
            approval: "",
            usage: true,
            archived: false,
            notified: false,
            contact: "",
            by: "",
            snooze: "",
            remark: "",
            item: "",
          }
        : { ...old };
      const match = (keys) =>
        check(
          keys.every((k) => r[k] === base[k]),
          "Conflict on #" + id + " — refresh and review",
        );
      if (!fresh) {
        match(["cid", "archived"]);
        if (["confirm", "notify", "snooze"].includes(type)) match(["revision"]);
        if (ctx.source === "Email") match(["revision"]);
        check(
          !r.archived || type === "restore" || type === "revert",
          "Archived record",
        );
      }
      if (type === "update" || fresh) {
        const keys = edit.filter((k) => Object.hasOwnProperty.call(values, k));
        if (!fresh) match(keys);
        keys.forEach((k) => (r[k] = values[k]));
        if (fresh || keys.includes("last") || keys.includes("days"))
          check(
            date(r.last) &&
              Number.isInteger(r.days) &&
              r.days > 0 &&
              r.days <= 36500,
            "Invalid date or cycle",
          );
      } else if (type === "revert") {
        match(["revision", ...fields]);
        if (values.archived !== r.archived && values.archived === false)
          check(senior, "Approval required");
        Object.assign(r, values);
      } else if (type === "undo") {
        const keys = fields.filter((k) =>
          Object.hasOwnProperty.call(values, k),
        );
        check(
          keys.every((k) =>
            ["last", "snooze", "by", "contact", "notified"].includes(k),
          ),
          "Cannot undo this action",
        );
        match(keys);
        keys.forEach((k) => (r[k] = values[k]));
      } else if (["confirm", "notify", "snooze"].includes(type)) {
        match(["last", "days", "notified", "contact", "snooze", "item"]);
        if (type === "confirm") {
          check(
            date(op.date) && op.date <= today && op.date >= r.last,
            "Check confirmation date",
          );
          r.last = op.date;
          r.notified = false;
          r.contact = "";
          r.by = "";
          r.snooze = "";
        } else if (type === "notify") {
          r.notified = true;
          r.contact = today;
          r.by = actor;
          r.snooze = "";
        } else {
          check(date(op.date) && op.date > today, "Choose a future date");
          r.snooze = op.date;
          r.notified = false;
        }
      } else {
        match(["approval"]);
        if (type === "request") {
          check(role === "ADMIN_A" || role === "IT", "Cannot request");
          r.approval = "PENDING_DELETE";
        } else {
          check(
            senior || (type === "archive" && role === "ADMIN_L"),
            "Approval required",
          );
          if (["approve", "reject"].includes(type))
            check(r.approval === "PENDING_DELETE", "Request closed");
          if (type === "reject") r.approval = "REJECTED";
          else {
            check(
              ["restore", "approve", "archive"].includes(type),
              "Unknown operation",
            );
            r.archived = type !== "restore";
            r.notified = r.archived;
            r.approval = r.archived ? "APPROVED_ARCHIVED" : "";
          }
        }
      }
      check(
        typeof r.name === "string" &&
          r.name.trim() &&
          r.name.length <= 250 &&
          typeof r.remark === "string" &&
          r.remark.length <= 4000 &&
          typeof r.item === "string" &&
          r.item.length <= 500 &&
          typeof r.usage === "boolean",
        "Invalid customer fields",
      );
      check(
        typeof r.cid === "string" && /^[\w-]{1,90}$/.test(r.cid),
        "Invalid customer number",
      );
      if (!fresh && fields.every((k) => r[k] === old[k])) continue;
      map.set(id, r);
      changes.push({
        group: op.group || "",
        type,
        before: old,
        after: { ...r },
        reason: String(op.reason || "").slice(0, 400),
      });
    }
    return { rows: Array.from(map.values()), changes };
  }
  function calendar(cfg, cached = {}) {
    const list = key => String(cfg[key] || "").split(",").map(s => s.trim()).filter(Boolean);
    const years = Object.keys(cached).filter(y => Array.isArray(cached[y]) &&
      cached[y].length >= 10 && cached[y].every(v => date(v) && v.startsWith(y)));
    return { off: list("HOLIDAY_EXTRA").concat(...years.map(y => cached[y])),
      work: list("WORK_EXTRA"), years };
  }
  function validateSettings(cfg) {
    const c = calendar(cfg);
    check([...c.off, ...c.work].every(date), "Use comma-separated YYYY-MM-DD dates");
    check(!c.work.some(d => c.off.includes(d)), "Remove conflicting workday overrides");
    check(!cfg.NOTICE_START || date(cfg.NOTICE_START), "Check notice start");
    check(!cfg.NOTICE_END || date(cfg.NOTICE_END), "Check notice end");
    check(!cfg.NOTICE_START || !cfg.NOTICE_END || cfg.NOTICE_START <= cfg.NOTICE_END,
      "Notice ends before it starts");
    check(/^[0-9]+$/.test(cfg.HIGHLIGHT ?? "0") && Number(cfg.HIGHLIGHT || 0) <= 36500,
      "Enter 0–36500 days for highlighting");
    check(/^[1-6]$/.test(cfg.WEEKLY_DAY ?? "1"), "Select Monday to Saturday");
    check(/^[0123](,[0123])*$/.test(cfg.PRINT), "Select a default print status");
    check(/^(?:[1-9]|[1-5][0-9]|60)$/.test(cfg.AUTOSAVE_SECONDS ?? "10"),
      "Choose 1 to 60 seconds");
  }
  function summarize(events) {
    const byUser = new Map();
    for (const e of events) {
      if (
        e.test || e.source === "Test" || e.sheet === "TEST" ||
        ![
          "notify",
          "confirm",
          "create",
          "update",
          "archive",
          "approve",
          "snooze",
          "undo",
          "restore",
          "request",
          "reject",
        ].includes(e.type)
      )
        continue;
      if (!byUser.has(e.actor))
        byUser.set(e.actor, {
          actor: e.actor,
          email: 0,
          web: 0,
          notify: 0,
          confirm: 0,
          create: 0,
          update: 0,
          archive: 0,
          batches: new Set(),
          clients: new Set(),
          filters: new Set(),
          customers: new Set(),
          confirmed: new Set(),
        });
      const u = byUser.get(e.actor);
      if (e.batch) u.batches.add(e.sheet + ":" + e.batch);
      if (e.cid) u.clients.add(e.sheet + ":" + e.cid);
      if (e.id) u.filters.add(e.sheet + ":" + e.id);
      if (["notify", "confirm"].includes(e.type)) {
        u[e.source === "Email" ? "email" : "web"]++;
        u[e.type === "notify" ? "customers" : "confirmed"].add(
          e.sheet + ":" + e.cid,
        );
      }
      const key = e.type === "approve" ? "archive" : e.type;
      u[key] = (u[key] || 0) + 1;
    }
    return Array.from(byUser.values(), (u) => ({
      ...u,
      batches: u.batches.size,
      clients: u.clients.size,
      filters: u.filters.size,
      customers: u.customers.size,
      confirmed: u.confirmed.size,
    }));
  }
  return { calendar, validateSettings, check, date, add, view, apply, summarize, statuses, fields, edit };
})();

export default Domain;
