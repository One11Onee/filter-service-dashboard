function health_(key, value) {
  PropertiesService.getScriptProperties().setProperty(
    "HEALTH_" + key,
    new Date().toISOString() + " · " + value,
  );
}
function workday_(day, cfg) {
  if (splitEmails_(cfg.WORK_EXTRA).includes(day)) return true;
  if (
    !new Date(day).getUTCDay() ||
    splitEmails_(cfg.HOLIDAY_EXTRA).includes(day)
  )
    return false;
  return !syncHolidays_(day.slice(0,4)).includes(day);
}
function syncHolidays_(year) {
  const store = PropertiesService.getScriptProperties(), key = "SGR_" + year;
  let dates = [];
  try {
    const cached = JSON.parse(store.getProperty(key) || "[]");
    if (Domain.calendar({}, {[year]:cached}).years.length) dates = cached;
  } catch (_) {}
  if (dates.length && Date.now() - Number(store.getProperty(key + "_AT") || 0) < 86400000)
    return dates;
  try {
    const x = JSON.parse(
      UrlFetchApp.fetch(
        "https://malaysia-holiday.dydxsoft.my/api/v1/holidays?year=" +
          year +
          "&state=SGR",
      ).getContentText(),
    );
    Domain.check(
      x.meta.state === "SGR" &&
        x.data.length >= 10 &&
        x.data.every((h) => Domain.date(h.date) && h.date.startsWith(year)),
      "Incomplete calendar",
    );
    dates = x.data.map((h) => h.date);
    store.setProperty(key, JSON.stringify(dates));
    store.setProperty(key + "_AT", String(Date.now()));
    health_("HOLIDAYS", "SGR · " + dates.length + " dates");
  } catch (err) {
    health_("HOLIDAYS", dates.length ? "Using cache" : "Calendar unavailable");
    if (!dates.length) throw Error("Check Selangor calendar");
  }
  return dates;
}
function once_(key, period, send) {
  const store = PropertiesService.getScriptProperties(),
    k = "SENT_" + key;
  if (store.getProperty(k) === period) return;
  try {
    send();
    store.setProperty(k, period);
  } catch (e) {
    health_(key, "Check delivery");
    throw e;
  }
}
function serviceHours_(day, hour) {
  return new Date(day).getUTCDay() !== 6 || Number(hour) < 12;
}
function sendDailyFilterEmails() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const red = getTargetSpreadsheet_("RED"),
      cfg = readConfigMap_(red),
      today = day_(),
      errors = [];
    if (cfg.MODE === "Maintenance") return;
    const hour = Number(Utilities.formatDate(new Date(), "Asia/Kuala_Lumpur", "HH"));
    if (hour !== 7 || !serviceHours_(today, hour) || !workday_(today, cfg)) return;
    try {
      checkSecretExpiration_(red, cfg);
    } catch (e) {
      errors.push("Credentials");
    }
    const test = mark_(cfg.MAIL_TEST);
    if (!mark_(cfg.DAILY_DISABLED))
      for (const code of ["RED", "GREEN"]) {
        try {
          once_((test ? "TEST_" : "") + code, today, () => {
            const ss = getTargetSpreadsheet_(code);
            processSingleSheetReminder_(
              ss,
              readConfigMap_(ss),
              code,
              test ? cfg.TEST_RECIPIENT : null,
            );
          });
        } catch (e) {
          errors.push(code);
        }
      }
    const weekday = new Date(today).getUTCDay() || 7;
    if (mark_(cfg.WEEKLY_ENABLED) && weekday >= Number(cfg.WEEKLY_DAY || 1)) {
      try {
        once_(
          (test ? "TEST_" : "") + "WEEKLY",
          Domain.add(today, 1 - weekday),
          () => weekly_(cfg, test ? cfg.TEST_RECIPIENT : null),
        );
      } catch (e) {
        errors.push("Weekly");
      }
    }
    if (errors.length) {
      const recipients = splitEmails_(cfg.ROLE_IT);
      if (recipients.length) once_((test ? "TEST_" : "") + "ALERT", today, () =>
        dispatchEmailWithFallback_(red, recipients, [], "Service check · " + today,
          "<p>Review service health for " + errors.join(", ") + ".</p>", "ALERT",
          null, test ? cfg.TEST_RECIPIENT : null));
      throw Error("Review delivery: " + errors.join(", "));
    }
  } finally {
    lock.releaseLock();
  }
}
function sendTest_(ss, code, email, kind) {
  const cfg = readConfigMap_(getTargetSpreadsheet_("RED"));
  const recipient = cfg.TEST_RECIPIENT || email;
  if (kind === "weekly") weekly_(cfg, recipient);
  else processSingleSheetReminder_(ss, readConfigMap_(ss), code, recipient);
}
function weekly_(cfg, testTo) {
  const today = day_(),
    end = Domain.add(today, -(new Date(today).getUTCDay() || 7)),
    start = Domain.add(end, -6);
  const activity = [],
    open = [];
  for (const code of ["RED", "GREEN"]) {
    const ss = getTargetSpreadsheet_(code);
    activity.push(
      ...events_(ss, code).filter(
        (e) => e.time.slice(0, 10) >= start && e.time.slice(0, 10) <= end,
      ),
    );
    const rows = dataset_(ss, code)
      .rows.filter((r) => r.usage && !r.archived)
      .map((r) => Domain.view(r, today));
    open.push([
      code,
      rows.filter((r) => r.status === 1).length,
      rows.filter((r) => r.late > 0).length,
      rows.filter((r) => r.late > 30).length,
      rows.filter(
        (r) => r.notified && r.contact && !(r.snooze > today) && r.contact < Domain.add(today, -7),
      ).length,
    ]);
  }
  const html = weeklyHtml_(start, end, today, activity, open);
  dispatchEmailWithFallback_(
    getTargetSpreadsheet_("RED"),
    splitEmails_(cfg.WEEKLY_TO || cfg.ROLE_BOSS),
    [],
    "Weekly service update · " + end,
    html,
    "WEEKLY",
    null,
    testTo,
  );
}
function weeklyHtml_(start, end, today, activity, open) {
  const summary = Domain.summarize(activity);
  const web = summary.reduce((n,u) => n + u.web, 0);
  const mail = summary.reduce((n,u) => n + u.email, 0);
  const sources = ["notify","confirm"].map(type => {
    const people = Domain.summarize(activity.filter(e => e.type === type));
    const web = people.reduce((n,u) => n + u.web, 0);
    const mail = people.reduce((n,u) => n + u.email, 0);
    const pct = n => web + mail ? Math.round(100*n/(web+mail)) + "%" : "—";
    return [type === "notify" ? "Notified" : "Confirm Done", web, pct(web), mail, pct(mail)];
  });
  const staff = summary.map((u) => [
    u.actor,
    u.customers,
    u.notify,
    u.confirmed,
    u.confirm,
    u.create,
    u.update,
    u.archive,
  ]);
  function table(headers, rows) {
    return (
      '<table cellpadding="8" cellspacing="0" width="100%" style="font:13px Arial;color:#173047;border-collapse:collapse">' +
      [headers, ...rows]
        .map(
          (row, i) =>
            '<tr style="background:' +
            (i ? (i % 2 ? "#f3f7f9" : "white") : "#d4ede9") +
            '">' +
            row.map((v) => "<td>" + escapeHtml_(String(v)) + "</td>").join("") +
            "</tr>",
        )
        .join("") +
      "</table>"
    );
  }
  const html =
    '<div style="font:15px Arial;color:#18304a;max-width:760px;margin:auto"><h2>Weekly service update</h2>' +
    start +
    " – " +
    end +
    "<h3>Team activity</h3>" +
    table(
      [
        "Team",
        "Clients notified",
        "Filters notified",
        "Clients confirmed",
        "Filters confirmed",
        "Added",
        "Edited",
        "Archived",
      ],
      staff,
    ) +
    (staff.length ? "" : "No recorded activity.") +
    "<p>Notify &amp; Confirm · Dashboard " + web + " · Email " + mail +
    (web + mail ? " (" + Math.round(100 * mail / (web + mail)) + "% by email)" : "") + "</p>" +
    "<h3>Work handled</h3>" +
    table(["Team","Customers","Filters","Saved batches"],summary.map(u=>[u.actor,u.clients,u.filters,u.batches])) +
    "<h3>Action sources</h3>" +
    table(["Action","Dashboard","Web share","Email","Mail share"],sources) +
    "<p>Confirmed means customer agreement. Filter actions include repeat activity. Coverage starts at Phase 2 and excludes manual spreadsheet edits.</p><h3>Open work on " +
    today +
    "</h3>" +
    table(
      [
        "Service",
        "Due soon",
        "Overdue",
        "Over 30 days late",
        "Notified over 7 days ago",
      ],
      open,
    ) +
    "<p>Categories may overlap. Dates use Malaysia time.</p></div>";
  return html;
}
