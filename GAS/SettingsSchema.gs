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
