import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";
import { onRequestPost } from "../functions/api.js";
const source = readdirSync("GAS")
  .filter((n) => n.endsWith(".gs"))
  .map((n) => readFileSync("GAS/" + n, "utf8"))
  .join("\n");
const ctx = {
  today: "2026-12-22",
  actor: "Alex",
  email: "a@example.invalid",
  role: "ADMIN_H",
  senior: true,
  source: "Dashboard",
};
const box = vm.createContext({
  console,
  Date,
  Utilities: {
    formatDate: (d) => d.toISOString().slice(0, 10),
    base64EncodeWebSafe: () => "preview",
    computeDigest: () => [],
    DigestAlgorithm: { SHA_256: 1 },
  },
});
vm.runInContext(source, box);
const D = box.Domain;
const r = {
  cid: "1",
  id: "51",
  name: "Aster",
  remark: "",
  item: "Carbon",
  days: 180,
  last: "2026-01-01",
  notified: false,
  usage: true,
  contact: "",
  snooze: "",
  by: "",
  archived: false,
  approval: "",
  revision: "",
};
const op = (type, values = {}) => ({
  type,
  base: r,
  id: r.id,
  values,
  date: ctx.today,
});
test("one customer can have multiple independent filter IDs", () => {
  const make = (item) => ({
    type: "create",
    cid: "Cgroup",
    values: { item, name: "Blue", days: 90, last: ctx.today },
  });
  const a = D.apply([r], [make("RO"), make("UV")], ctx);
  assert.equal(a.rows[1].cid, "2");
  assert.equal(a.rows[2].cid, "2");
  assert.equal(a.rows[2].id, "53");
});
test("preserve changes to other fields and reject stale edits", () => {
  assert.equal(
    D.apply([{ ...r, remark: "keep" }], [op("update", { days: 90 })], ctx)
      .rows[0].remark,
    "keep",
  );
  assert.throws(
    () => D.apply([{ ...r, days: 30 }], [op("update", { days: 90 })], ctx),
    /Conflict/,
  );
  assert.throws(
    () => D.apply([{ ...r, revision: "later" }], [op("confirm")], ctx),
    /Conflict/,
  );
});
test("contact, snooze, confirm and permissions", () => {
  const row = D.apply([r], [op("notify")], ctx).rows[0];
  assert.equal(row.by, "Alex");
  assert.throws(() => D.apply([r], [op("snooze")], ctx));
  assert.equal(D.apply([r], [op("confirm")], ctx).rows[0].last, ctx.today);
  assert.throws(() =>
    D.apply([r], [op("archive")], { ...ctx, role: "ADMIN_A", senior: false }),
  );
  assert.equal(
    D.view({ ...r, last: "2026-12-18", days: 2 }, ctx.today).next,
    "2026-12-18",
  );
});
test("staff and source counts exclude test traffic", () => {
  const e = {
    type: "notify",
    actor: "Alex",
    sheet: "RED",
    cid: "1",
    source: "Email",
  };
  const [u] = D.summarize([
    e,
    { ...e, source: "Dashboard" },
    { ...e, test: true },
  ]);
  assert.equal(u.customers, 1);
  assert.equal(u.email, 1);
  assert.equal(u.web, 1);
  assert.equal(u.notify, 2);
});
test("bridge refuses missing config or identity", async () => {
  const request = new Request("https://example.invalid/api", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://example.invalid",
    },
  });
  assert.equal((await onRequestPost({ request, env: {} })).status, 503);
  assert.equal(
    (
      await onRequestPost({
        request,
        env: {
          ACCESS_AUD: "a",
          ACCESS_ISSUER: "https://example.invalid",
          BRIDGE_TOKEN: "x",
          GAS_URL: "x",
        },
      })
    ).status,
    401,
  );
});
test("preview is read-only, preserves filter IDs and only assigns customer numbers", () => {
  const a = [
    ["ID", "Name", "Remark", "Filter / Service Name"],
    [51, "Blue", "", "A"],
    [52, "Blue", "", "B"],
    [62, "Pink", "", "A"],
  ];
  box.getTargetSpreadsheet_ = () => ({
    getId: () => 1,
    getSheetByName: (k) =>
      k === "Sheet 1"
        ? { getSheetId: () => 1, getDataRange: () => ({ getValues: () => a }) }
        : { getLastColumn: () => 10 },
  });
  const plan = box.numberingPlan_("RED");
  assert.equal(plan.next.flat().join(","), "51,51,62");
  assert.equal(a[1][0], 51);
  assert.equal(box.numberingPlan_("GREEN").next.flat().join(","), "51,52,62");
});
test("batch writes only changed cells, audit and retry receipt in same Sheets call", () => {
  const sheet = {
    getSheetId: () => 1,
    getLastRow: () => 2,
    getMaxRows: () => 100,
  };
  const ss = {
    getSheetByName: () => ({
      getLastRow: () => 1,
      getSheetId: () => 2,
      getRange: () => ({ getValue: () => "Operation" }),
    }),
    getId: () => 1,
  };
  box.dataset_ = () => ({
    s: sheet,
    headers: [],
    cols: { revision: 12, remark: 2, last: 5 },
    index: new Map([["51", 2]]),
    rows: [r],
  });
  let req;
  box.Sheets = {
    Spreadsheets: {
      batchUpdate: (obj) => {
        req = obj.requests;
      },
    },
  };
  const result = box.writeBatch_(
    ss,
    "RED",
    [op("update", { remark: "one" })],
    ctx,
    "a".repeat(36),
  );
  assert.equal(result.delta[0].remark, "one");
  assert.equal(req.length, 3);
  assert.ok(req[2].appendCells);
});
test("test mail replaces all recipients and strips live links", () => {
  let delivery;
  box.readConfigMap_ = () => ({ ENABLE_MS_GRAPH: "TRUE", ROLE_IT: "test@example.invalid" });
  box.health_ = () => {};
  box.sendViaMsGraph_ = (...args) => (delivery = args);
  box.dispatchEmailWithFallback_(
    {},
    ["regular"],
    ["cc"],
    "Reminder",
    '<a href="link">Confirm</a>',
    "RED",
    null,
    "test@example.invalid",
  );
  assert.equal(delivery[0].join(), "test@example.invalid");
  assert.equal(delivery[1].length, 0);
  assert.ok(!delivery[3].includes("href"));
});
