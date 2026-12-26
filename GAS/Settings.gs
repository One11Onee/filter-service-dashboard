function keys_(code) {
  if (code === "TEST")
    return [
      "PRINT",
      "AUTOSAVE_SECONDS",
      "NOTICE",
      "NOTICE_START",
      "NOTICE_END",
      "HIGHLIGHT",
      "OPTIONS_RED_FILTER",
      "OPTIONS_CYCLES",
      "HOLIDAY_EXTRA",
      "WORK_EXTRA",
      "MODE",
    ];
  const own = [
    "TO_EMAIL",
    "CC_EMAILS",
    "PRINT",
    "ENABLE_MS_GRAPH",
    "SHEET_LABEL",
  ];
  if (code === "GREEN") return own;
  return own.concat(
    [
      "AUTOSAVE_SECONDS",
      "MODE",
      "NOTICE",
      "NOTICE_START",
      "NOTICE_END",
      "HIGHLIGHT",
      "OPTIONS_CYCLES",
      "OPTIONS_RED_FILTER",
      "OPTIONS_GREEN_PLAN",
      "WEEKLY_TO",
      "WEEKLY_DAY",
      "WEEKLY_ENABLED",
      "HOLIDAY_EXTRA",
      "WORK_EXTRA",
      "TEST_RECIPIENT",
      "MAIL_TEST",
      "DAILY_DISABLED",
    ],
    ...["IT", "ADMIN_A", "ADMIN_H", "ADMIN_L", "BOSS"].map((r) => [
      "NAME_" + r,
      "ROLE_" + r,
      ...(r === "IT" ? [] : ["ACCESS_" + r + "_RED", "ACCESS_" + r + "_GREEN"]),
    ]),
  );
}
function options_(code, R, G) {
  const cfg = code !== "GREEN" ? { ...G, ...R } : G,
    fields = {};
  for (const key of keys_(code)) {
    const m = key.match(/^ACCESS_(.+)_(RED|GREEN)$/);
    let val = cfg[key];
    if (!val && m)
      val = getAllowedSheetsForRole_(m[1], cfg).includes(m[2])
        ? "Edit"
        : "None";
    if (key === "ROLE_ADMIN_L" && !val) val = G.ROLL_ADMIN_L;
    const defaults = {
      AUTOSAVE_SECONDS: "10",
      MODE: "Normal",
      PRINT: "0,1",
      ENABLE_MS_GRAPH: "TRUE",
      WEEKLY_DAY: "1",
      HIGHLIGHT: "0",
      WEEKLY_ENABLED: "FALSE",
      MAIL_TEST: "FALSE",
      DAILY_DISABLED: "FALSE",
    };
    fields[key] =
      val instanceof Date
        ? day_(val)
        : String(val == null || val === "" ? defaults[key] || "" : val);
  }
  return fields;
}
function panel_(ss, code, R, G) {
  // The control panel must remain usable when operational data needs repair.
  const health = {},
    issues = [],
    invalidRows = [];
  let events = [];
  try {
    const { rows } = dataset_(ss, code, invalidRows);
    for (const r of rows)
      if (
        !r.id.startsWith("unassigned-") &&
        (!Domain.date(r.last) || !Number.isInteger(r.days) || r.days < 1)
      )
        issues.push(r.id);
    health["Sheet 1"] =
      rows.length + " records · " + invalidRows.length + " numbering issues";
  } catch (e) {
    health["Sheet 1"] = "Check required sheet and column names";
  }
  try {
    events = events_(ss, code).slice(-5000);
    health["Audit"] = events.length + " Phase 2 events";
  } catch (e) {
    health["Audit"] = "Check _Audit_Log";
  }
  if (code === "TEST") health["Email"] = "Disabled in TEST";
  else
    for (const k of ["RED", "GREEN", "WEEKLY", "HOLIDAYS"])
      health[k] =
        PropertiesService.getScriptProperties().getProperty("HEALTH_" + k) ||
        "Not checked";
  return { fields: options_(code, R, G), issues, invalidRows, health, events };
}
function configure_(ss, code, b, email, isolated = null) {
  const cfg = ss.getSheetByName("IT_Config"),
    rows = cfg.getDataRange().getValues();
  const current = options_(
    code,
    readConfigMap_(isolated || getTargetSpreadsheet_("RED")),
    isolated ? {} : readConfigMap_(getTargetSpreadsheet_("GREEN")),
  );
  const req = [];
  for (const k of Object.keys(b.patch)) {
    const v = text_(b.patch[k]);
    Domain.check(
      keys_(code).includes(k) && v.length <= 4000 && current[k] === b.base[k],
      "Invalid setting or conflict: " + k,
    );
    if (k === "AUTOSAVE_SECONDS")
      Domain.check(
        /^(?:[1-9]|[1-5][0-9]|60)$/.test(v),
        "Choose 1 to 60 seconds",
      );
    if (k === "PRINT")
      Domain.check(/^[0123](,[0123])*$/.test(v), "Choose a print status");
    if (k === "ROLE_IT") Domain.check(inCsv_(email, v), "Keep your IT access");
    if (k.startsWith("ACCESS_"))
      Domain.check(["View", "Edit", "None"].includes(v), "Invalid access");
    if (k === "MODE")
      Domain.check(
        ["Normal", "Read Only", "Maintenance"].includes(v),
        "Invalid mode",
      );
    if (/^(ROLE_|TO_EMAIL|CC_EMAILS|WEEKLY_TO|TEST_RECIPIENT)/.test(k))
      Domain.check(
        splitEmails_(v).every((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)),
        "Invalid email",
      );
    if (k === "TO_EMAIL") Domain.check(v, "Set at least one recipient");
    let row = rows.findIndex((x) => x[0] === k);
    if (row < 0) {
      row = rows.length;
      rows.push([k]);
      req.push(cell_(cfg.getSheetId(), row + 1, 0, k));
    }
    req.push(cell_(cfg.getSheetId(), row + 1, 1, v));
  }
  const settings = { ...current, ...b.patch };
  Domain.validateSettings(settings);
  if (code === "RED" && mark_(settings.MAIL_TEST))
    Domain.check(
      splitEmails_(settings.TEST_RECIPIENT).length === 1 && inCsv_(settings.TEST_RECIPIENT.trim(), settings.ROLE_IT),
      "Enter one IT test address",
    );
  if (req.length) {
    const audit = ss.getSheetByName("_Audit_Log");
    req.push({
      appendCells: {
        sheetId: audit.getSheetId(),
        rows: [
          {
            values: [
              day_(),
              email,
              "IT",
              "",
              "",
              "CONFIG",
              Object.keys(b.patch).join(", "),
              JSON.stringify(b.base),
              JSON.stringify(b.patch),
            ].map((stringValue) => ({ userEnteredValue: { stringValue } })),
          },
        ],
        fields: "userEnteredValue",
      },
    });
    Sheets.Spreadsheets.batchUpdate({ requests: req }, ss.getId());
  }
  return { ok: true };
}
