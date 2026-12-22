// Run previewNumbering only. The second function requires a matching review token.
// Override a grouping before preview by assigning distinct group keys to filter numbers.
const GROUP_OVERRIDES = { RED: {}, GREEN: {} };
function numberingPlan_(code) {
  const ss = getTargetSpreadsheet_(code),
    s = ss.getSheetByName("Sheet 1"),
    audit = ss.getSheetByName("_Audit_Log");
  const [h, ...rows] = s.getDataRange().getValues();
  Domain.check(
    ["第 1 列", "ID", "No.", ""].includes(text_(h[0])),
    "Unexpected first header",
  );
  Domain.check(
    !h.includes("Filter ID") &&
      h.includes("Name") &&
      audit &&
      [10, 16].includes(audit.getLastColumn()),
    "Check " + code + " schema or existing migration",
  );
  const groups = new Map(),
    ids = new Set(),
    review = [],
    mapping = [];
  const next = rows.map((row, i) => {
    if (!text_(row[h.indexOf("Name")])) return [""];
    const id = text_(row[0]);
    Domain.check(/^\d+$/.test(id) && !ids.has(id), "Fix No. at " + (i + 2));
    ids.add(id);
    const name = text_(row[h.indexOf("Name")]).toLowerCase();
    const key =
      GROUP_OVERRIDES[code][id] || (code === "GREEN" ? "green-" + id : name);
    if (!groups.has(key))
      groups.set(key, {
        number: Number(id),
        filters: [],
        items: new Set(),
        note: row[h.indexOf("Remark")],
      });
    const group = groups.get(key),
      item = text_(row[h.indexOf("Filter / Service Name")]).toLowerCase();
    group.number = Math.min(group.number, Number(id));
    if (group.items.has(item) || group.note !== row[h.indexOf("Remark")])
      review.push([i + 2, id, group.number]);
    group.items.add(item);
    group.filters.push(id);
    mapping.push([id, group.number, name, item]);
    return [group.number];
  });
  const minimum = new Map();
  for (const group of groups.values())
    for (const id of group.filters) minimum.set(id, group.number);
  next.forEach((v, i) => {
    if (v[0] !== "") v[0] = minimum.get(text_(rows[i][0]));
  });
  for (const m of mapping) m[1] = minimum.get(m[0]);
  for (const v of review) v[2] = minimum.get(v[1]);
  const token = Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      JSON.stringify([
        code,
        ss.getId(),
        s.getSheetId(),
        h,
        mapping,
        review,
        rows.map((r) => r[0]),
      ]),
    ),
  );
  const extra = [
    "Filter ID",
    "Contacted",
    "Contacted By",
    "Snooze Until",
    "Revision",
    "Approval Status",
  ].filter((k) => !h.includes(k));
  return {
    ss,
    s,
    audit,
    extra,
    h,
    rows,
    next,
    token,
    report: {
      code,
      filters: ids.size,
      customers: groups.size,
      review,
      groups: Array.from(groups.values(), (g) => [g.number, g.filters]).filter(
        (g) => g[1].length > 1,
      ),
      extra,
      token,
    },
  };
}
function auditPreview_(ss) {
  const a = ss.getSheetByName("_Audit_Log");
  return Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      JSON.stringify([
        ss.getId(),
        a.getSheetId(),
        a.getRange(1, 1, 1, 10).getValues(),
      ]),
    ),
  );
}
function previewNumbering() {
  for (const code of ["RED", "GREEN"]) {
    const { report } = numberingPlan_(code);
    console.log(
      JSON.stringify({
        ...report,
        groups: undefined,
        auditToken: auditPreview_(getTargetSpreadsheet_(code)),
      }),
    );
    for (let i = 0; i < report.groups.length; i += 50)
      console.log(JSON.stringify(report.groups.slice(i, i + 50)));
  }
}
// Each entry point covers ONE tab only. None are installed as triggers.
function applyRedNumbers() {
  applyReviewedNumbering_("RED", "NUMBERS");
}
function applyGreenNumbers() {
  applyReviewedNumbering_("GREEN", "NUMBERS");
}
function extendRedAudit() {
  applyReviewedNumbering_("RED", "AUDIT");
}
function extendGreenAudit() {
  applyReviewedNumbering_("GREEN", "AUDIT");
}
function applyReviewedNumbering_(code, scope) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const store = PropertiesService.getScriptProperties();
    Domain.check(
      ["RED", "GREEN"].includes(code) && ["AUDIT", "NUMBERS"].includes(scope),
      "Missing scope",
    );
    const key = "APPROVE_" + code + "_" + scope;
    if (scope === "AUDIT") {
      const ss = getTargetSpreadsheet_(code),
        audit = ss.getSheetByName("_Audit_Log");
      Domain.check(
        audit.getLastColumn() === 10 &&
          audit.getMaxColumns() >= 16 &&
          store.getProperty(key) === auditPreview_(ss),
        "Review audit headers first",
      );
      const requests = [
        "Batch",
        "Source",
        "Customer Key",
        "Event",
        "User Label",
        "Operation",
      ].map((k, i) => cell_(audit.getSheetId(), 1, 10 + i, k));
      store.deleteProperty(key);
      Sheets.Spreadsheets.batchUpdate({ requests }, ss.getId());
      return;
    }
    const { s, ss, h, rows, next, extra, token } = numberingPlan_(code);
    Domain.check(
      store.getProperty(key) === token,
      "Review this numbering plan first",
    );
    {
      const sheetId = s.getSheetId(),
        start = h.length,
        requests = [];
      if (start + extra.length > s.getMaxColumns())
        requests.push({
          appendDimension: {
            sheetId,
            dimension: "COLUMNS",
            length: extra.length,
          },
        });
      const column = (col, values) =>
        requests.push({
          updateCells: {
            start: { sheetId, rowIndex: 0, columnIndex: col },
            rows: values.map((value) => ({
              values: [
                value === ""
                  ? {}
                  : {
                      userEnteredValue:
                        typeof value === "number"
                          ? { numberValue: value }
                          : { stringValue: value },
                    },
              ],
            })),
            fields: "userEnteredValue",
          },
        });
      column(start, [
        "Filter ID",
        ...rows.map((r, i) => (next[i][0] ? text_(r[0]) : "")),
      ]);
      requests.push(cell_(sheetId, 1, 0, "No."));
      next.forEach(([value], i) => {
        if (value) requests.push(cell_(sheetId, i + 2, 0, value));
      });
      extra
        .slice(1)
        .forEach((k, i) => requests.push(cell_(sheetId, 1, start + 1 + i, k)));
      requests.push({
        updateDimensionProperties: {
          range: {
            sheetId,
            dimension: "COLUMNS",
            startIndex: start,
            endIndex: start + 1,
          },
          properties: { hiddenByUser: true },
          fields: "hiddenByUser",
        },
      });
      store.deleteProperty(key);
      Sheets.Spreadsheets.batchUpdate({ requests }, ss.getId());
    }
  } finally {
    lock.releaseLock();
  }
}
