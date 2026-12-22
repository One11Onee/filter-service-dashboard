import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const src = (name) => readFileSync("GAS/" + name + ".gs", "utf8");
function isolated(config = {}) {
  const box = {
    readConfigMap_: () => ({
      ENVIRONMENT: "TEST",
      MAIL_ENABLED: false,
      ROLE_IT: "it@example.invalid",
      ...config,
    }),
    splitEmails_: (v) => String(v || "").split(","),
    day_: () => "2026-12-22",
  };
  vm.runInNewContext(
    ["Domain", "Api", "Settings", "webApp"].map(src).join("\n"),
    box,
  );
  box.getTargetSpreadsheet_ = () => {
    throw Error("Attempted production access");
  };
  return (action, extra = {}) =>
    box.dispatch_(
      { email: "it@example.invalid", sheet: "TEST", action, ...extra },
      {},
    );
}
test("TEST cannot select production, mail or non-IT accounts", () => {
  const run = isolated();
  assert.equal(run("session").sheets.join(), "TEST");
  assert.equal(run("session").canEdit, false);
  assert.throws(() => run("save"), /Read only/);
  assert.throws(() => run("configure"), /Unknown action/);
  for (const sheet of ["RED", "GREEN"])
    assert.throws(() => run("read", { sheet }));
  for (const action of ["testMail", "link"])
    assert.throws(() => run(action), /disabled/);
  assert.throws(() => run("session", { email: "other@example.invalid" }));
  for (const cfg of [
    { MAIL_ENABLED: true },
    { GREEN_SHEET_ID: "present" },
    { TO_EMAIL: "recipient" },
    { ENVIRONMENT: "RED" },
  ])
    assert.throws(() => isolated(cfg)("session"), /isolation/);
});
test("migration uses minimum original ID even for unsorted rows", () => {
  const srcRows = [
    ["No.", "Name", "Remark", "Filter / Service Name"],
    [375, "Alpha", "", "B"],
    [2, "Beta", "", "B"],
    [1, "Alpha", "", "A"],
  ];
  const box = {
    text_: (x) => String(x || "").trim(),
    getTargetSpreadsheet_: () => ({
      getId: () => 1,
      getSheetByName: (k) =>
        k === "Sheet 1"
          ? {
              getSheetId: () => 2,
              getDataRange: () => ({ getValues: () => srcRows }),
            }
          : { getLastColumn: () => 10 },
    }),
    Utilities: {
      DigestAlgorithm: {},
      computeDigest: () => [],
      base64EncodeWebSafe: () => "mock",
    },
  };
  vm.runInNewContext(src("Domain") + "\n" + src("Migration"), box);
  assert.equal(box.numberingPlan_("RED").next.flat().join(), "1,2,1");
  assert.equal(srcRows[1][0], 375);
});

test("manual additions keep the list readable but writes reject invalid IDs", () => {
  const box = {};
  vm.runInNewContext(src("Domain") + "\n" + src("Records"), box);
  const headers = [...Object.values(box.colNames_("TEST")), "Filter ID"];
  const row = headers.map(
    (k) => ({ Name: "Example", "No.": 1, "Filter ID": 4 })[k] ?? "",
  );
  const doc = {
    getSheetByName: () => ({
      getDataRange: () => ({
        getValues: () => [headers, row, row, [...row.slice(0, -1), ""]],
      }),
    }),
  };
  const issues = [];
  assert.equal(box.dataset_(doc, "TEST", issues).rows.length, 3);
  assert.deepEqual(issues, [3, 4]);
  assert.throws(() => box.dataset_(doc, "TEST"), /Filter ID at row 3/);
});

test("IT Panel still opens with missing IDs and incomplete audit setup", () => {
  const box = {};
  vm.runInNewContext(
    ["Domain", "Records", "Settings", "webApp"].map(src).join("\n"),
    box,
  );
  const h = [...Object.values(box.colNames_("TEST")), "Filter ID"];
  const row = h.map((k) => (k === "Name" ? "QA" : k === "No." ? 1 : ""));
  const ss = {
    getSheetByName: (n) =>
      n === "Sheet 1"
        ? { getDataRange: () => ({ getValues: () => [h, row] }) }
        : null,
  };
  const panel = box.panel_(ss, "TEST", { PRINT: "0,1" }, {});
  assert.equal(panel.invalidRows.join(), "2");
  assert.equal(panel.fields.PRINT, "0,1");
  assert.equal(panel.health.Email, "Disabled in TEST");
  assert.equal(panel.health.Audit, "Check _Audit_Log");
  assert.ok(!("TO_EMAIL" in panel.fields));
});
test("production resolver rejects unknown or test bindings", () => {
  const box = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({}) },
    readConfigMap_: () => ({ ENVIRONMENT: "TEST" }),
  };
  vm.runInNewContext(src("webApp"), box);
  for (const key of ["RED", "GREEN", "TEST", ""])
    assert.throws(() => box.getTargetSpreadsheet_(key));
});

test("GREEN keeps same-name customers separate and accepts its original columns", () => {
  const rows = [
    [
      "No.",
      "Name",
      "Remark",
      "Phone Number",
      "Last Changed Date",
      "Change Cycle (Days)",
      "Next Change Date",
      "Notification Date",
      "Status",
      "Notification Status",
    ],
    [1, "Example", "", "001"],
    [2, "Example", "", "002"],
  ];
  const sheet = {
    getSheetId: () => 2,
    getDataRange: () => ({ getValues: () => rows }),
  };
  const ss = {
    getId: () => 1,
    getSheetByName: (k) =>
      k === "Sheet 1" ? sheet : { getLastColumn: () => 10 },
  };
  const box = {
    getTargetSpreadsheet_: () => ss,
    Utilities: {
      DigestAlgorithm: {},
      computeDigest: () => [],
      base64EncodeWebSafe: () => "",
    },
  };
  vm.runInNewContext(
    ["Domain", "Records", "Migration"].map(src).join("\n"),
    box,
  );
  const plan = box.numberingPlan_("GREEN");
  assert.equal(plan.report.customers, 2);
  rows[0].push(...plan.extra);
  rows[1][10] = 1;
  rows[2][10] = 2;
  const result = box.dataset_(ss, "GREEN").rows;
  assert.equal(result[1].item, "002");
  assert.equal(result[0].usage, true);
  assert.equal(result[1].cid, "2");
});
