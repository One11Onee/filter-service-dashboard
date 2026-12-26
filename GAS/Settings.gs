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
      "WEEKLY_DAY", "WEEKLY_ENABLED", "DAILY_DISABLED", "NAME_IT",
      ...["ADMIN_A","ADMIN_H","ADMIN_L","BOSS"].flatMap(role => [
        "SIM_NAME_"+role, "SIM_ROLE_"+role,
        "SIM_ACCESS_"+role+"_RED", "SIM_ACCESS_"+role+"_GREEN",
      ]),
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
    const m = key.replace(/^SIM_/,"").match(/^ACCESS_(.+)_(RED|GREEN)$/);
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
  const dataLabel = code === "TEST" && typeof TEST_SPLIT_BUILD !== "undefined" && TEST_SPLIT_BUILD
    ? "Customers / Filters" : "Sheet 1";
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
    health[dataLabel] =
      rows.length + " records · " + invalidRows.length + " numbering issues";
  } catch (e) {
    health[dataLabel] = "Check required sheet and column names";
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
  const testDelivery = code === "TEST" && typeof TEST_DELIVERY !== "undefined" && TEST_DELIVERY;
  if (code === "TEST") {
    const props = PropertiesService.getScriptProperties();
    if (testDelivery) {
      health.Email = props.getProperty("TEST_MAIL_LAST") || "Manual only · No delivery recorded";
      health.Graph = ["MS_TENANT_ID","MS_CLIENT_ID","MS_CLIENT_SECRET","MS_SENDER_EMAIL"]
        .every(k=>props.getProperty(k)) ? "Configured · Verify acceptance" : "Missing TEST credentials";
    }
    const year = day_().slice(0,4);
    if (testDelivery) {
      for (const y of [year, String(Number(year)+1)]) {
        if (Date.now() - Number(props.getProperty("CHECK_SGR_"+y) || 0) < 3600000) continue;
        try {
          props.setProperty("CHECK_SGR_"+y, String(Date.now()));
          syncHolidays_(y);
        } catch (_) { health["Calendar "+y] = "Unavailable"; }
      }
    }
    let dates = [];
    try { dates = JSON.parse(props.getProperty("SGR_"+year) || "[]"); } catch (_) {}
    health.Calendar = Domain.calendar({}, {[year]:dates}).years.length ?
      "Selangor " + year + " · " + dates.length + " dates" : "No verified holiday cache";
    health.Mode = R.MODE || "Normal";
  }
  return { fields: options_(code, R, G), issues, invalidRows, health, events, testDelivery };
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
    if (/^(SIM_)?ACCESS_/.test(k))
      Domain.check(["View", "Edit", "None"].includes(v), "Invalid access");
    if (k === "MODE")
      Domain.check(
        ["Normal", "Read Only", "Maintenance"].includes(v),
        "Invalid mode",
      );
    if (/^(SIM_ROLE_|ROLE_|TO_EMAIL|CC_EMAILS|WEEKLY_TO|TEST_RECIPIENT)/.test(k))
      Domain.check(
        splitEmails_(v).every((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)),
        "Invalid email",
      );
    if (["WEEKLY_ENABLED","DAILY_DISABLED","MAIL_TEST","ENABLE_MS_GRAPH"].includes(k))
      Domain.check(["TRUE","FALSE"].includes(v), "Check switch");
    if (k === "OPTIONS_CYCLES" && v)
      Domain.check(v.split(",").every(x => /^\d+$/.test(x.trim()) && +x > 0 && +x <= 36500), "Invalid cycle");
    if (k === "OPTIONS_RED_FILTER" && v) {
      const seen = new Set();
      for (const pair of v.split(",")) {
        const [model, days, extra] = pair.split(":");
        const name = model.trim().toLowerCase();
        Domain.check(name && !seen.has(name) && extra === undefined &&
          Number.isInteger(+days) && +days > 0 && +days <= 36500, "Invalid or duplicate model");
        seen.add(name);
      }
    }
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
              Utilities.formatDate(new Date(),"Asia/Kuala_Lumpur","yyyy-MM-dd HH:mm:ss"),
              email,
              "IT",
              "",
              "",
              "CONFIG",
              Object.keys(b.patch).join(", "),
              JSON.stringify(b.base),
              JSON.stringify(b.patch), "", "", code === "TEST" ? "Test" : "Dashboard", "", "configure", email, "",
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
