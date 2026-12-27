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
