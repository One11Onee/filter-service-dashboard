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
