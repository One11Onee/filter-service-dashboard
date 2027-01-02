function doGet() {
  return HtmlService.createHtmlOutput(
    "Open the dashboard to review this request. Older links are read-only.",
  );
}
function doPost(e) {
  const out = (x) =>
    ContentService.createTextOutput(JSON.stringify(x)).setMimeType(
      ContentService.MimeType.JSON,
    );
  const started=Date.now();
  const lock = LockService.getScriptLock();
  try {
    const b = JSON.parse(e.postData.contents),
      secret =
        PropertiesService.getScriptProperties().getProperty("BRIDGE_TOKEN");
    if (
      !secret ||
      secret !== b.token ||
      !["RED", "GREEN"].includes(b.sheet) ||
      typeof b.email !== "string" || !b.email.trim()
    )
      return out({ error: "Access denied" });
    const waiting=Date.now();
    if (!lock.tryLock(12000)) return out({ error: "Busy", retry: true });
    const lockMs=Date.now()-waiting;
    const result = dispatch_(b);
    if (result && ["session","read","save"].includes(b.action))
      result._betaTiming = {gas: Date.now()-started,lock:lockMs};
    return out(result);
  } catch (err) {
    const reason=String(err.message);
    if(/quota|service invoked|internal error|timed out|unavailable/i.test(reason))
      return out({error:"Temporary service failure",retry:true});
    return out({error:/^(Access denied|Read only|No access to this service|Maintenance in progress|Approval required|View as is read only)$/.test(reason)?reason:"Request rejected. Sync and check the record."});
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
function dispatch_(b, isolated = null) {
  const out = (x) => x;
  const red = isolated || getTargetSpreadsheet_("RED"),
    green = isolated || getTargetSpreadsheet_("GREEN");
  const R = readConfigMap_(red),
    G = isolated ? {} : readConfigMap_(green),
    config = { ...G, ...R };
  const splitTest = !!isolated && typeof TEST_SPLIT_BUILD !== "undefined" &&
    TEST_SPLIT_BUILD === true;
  if (splitTest) Domain.check(!b.viewAs && !b.source, "Invalid TEST identity");
  const email = b.email,
    code = b.sheet,
    ss = code === "RED" ? red : green;
  const auth = resolveEffectiveAuth_(email, b.viewAs, null, config);
  const role = auth.effectiveRole,
    admin = auth.actualRole === "IT",
    it = role === "IT",
    senior = ROLE_LEVELS[role] >= 60;
  Domain.check(role !== "GUEST", "Access denied");
  const levels = (key) =>
    key === "IT"
      ? "Edit"
      : config["ACCESS_" + role + "_" + key] ||
        (getAllowedSheetsForRole_(role, config).includes(key)
          ? "Edit"
          : "None");
  if (isolated)
    Domain.check(
      admin &&
        code === "TEST" &&
        R.ENVIRONMENT === "TEST" &&
        String(R.MAIL_ENABLED).toUpperCase() === "FALSE" &&
        !R.GREEN_SHEET_ID &&
        !R.TO_EMAIL &&
        !R.CC_EMAILS,
      "TEST isolation check failed",
    );
  if (!isolated)
    Domain.check(["RED", "GREEN"].includes(code), "Invalid production service");
  const sheets = isolated
    ? ["TEST"]
    : ["RED", "GREEN"].filter((k) => it || levels(k) !== "None");
  const mode = config.MODE || "Normal";
  const ctx = {
    email,
    role,
    actor: auth.roleLabels[auth.actualRole],
    today: day_(),
    senior,
    source: isolated ? "Test" : "Dashboard",
  };
  const canEdit = admin && !it ? false :
    isolated ? splitTest && it && mode === "Normal" :
      (it || (mode === "Normal" && levels(code) === "Edit"));
  Domain.check(it || mode !== "Maintenance", "Maintenance in progress");
  const needsProfile=["session","read","link","mailView"].includes(b.action);
  const calendars = {};
  if(needsProfile)for (const y of [Number(ctx.today.slice(0,4)), Number(ctx.today.slice(0,4)) + 1]) {
    try {
      calendars[y] = JSON.parse(PropertiesService.getScriptProperties().getProperty("SGR_" + y) || "[]");
    } catch (_) { /* Show provisional dates when cache is unavailable. */ }
  }
  const profile = !needsProfile ? null : {
    calendar: Domain.calendar(config, calendars),
    ...ctx,
    ...(admin ? {roleLabels:auth.roleLabels} : {}),
    admin,
    it,
    canEdit,
    mode,
    sheets,
    notice:
      (!config.NOTICE_START ||
        ctx.today >=
          (asDay_(config.NOTICE_START) || String(config.NOTICE_START))) &&
      (!config.NOTICE_END ||
        ctx.today <= (asDay_(config.NOTICE_END) || String(config.NOTICE_END)))
        ? config.NOTICE || ""
        : "",
    autosave: Number(R.AUTOSAVE_SECONDS || 10),
    print: String((code !== "GREEN" ? R : G).PRINT || "0,1"),
    highlight: Number(config.HIGHLIGHT || 0),
    options: buildDropdownOptions_(config),
  };
  if (b.action === "session") return out(profile);
  if(admin && !it) Domain.check(["read","history","audit"].includes(b.action),"View as is read only");
  Domain.check(sheets.includes(code), "No access to this service");
  if (b.action === "read") {
    const issues = [];
    const rows = dataset_(ss, code, issues).rows.filter(
      (r) => senior || !r.archived,
    );
    if (issues.length) {
      profile.canEdit = false;
      profile.dataWarning =
        "Read only · Check No. and hidden Filter ID in Filters at rows " +
        issues.slice(0, 20).join(", ") +
        (issues.length > 20 ? " …" : "") +
        ". Keep each Filter ID unique, then click Sync.";
    }
    return out({ profile, rows });
  }
  if (splitTest && typeof TEST_DELIVERY !== "undefined" && TEST_DELIVERY &&
      ["report","mailView","mailCommit"].includes(b.action)) {
    Domain.check(it && canEdit && code === "TEST", "IT in Normal mode only");
    if (b.action === "report") return testReport_(ss, b, ctx);
    const checkedSet=dataset_(ss,code);
    const row = checkedSet.rows.find(r=>r.id === b.id);
    Domain.check(row && row.usage && !row.archived && !row.notified &&
      !(row.snooze > ctx.today) && Domain.view(row,ctx.today).status < 2 &&
      (row.revision || "initial") === b.rev && ["notify","confirm"].includes(b.type),
      "Expired TEST link");
    if (b.action === "mailView") return {row,profile};
    return writeBatch_(ss, code, [{type:b.type,id:row.id,base:row,date:b.date,group:b.batch}],
      {...ctx,source:"Email"}, b.batch,checkedSet);
  }
  if (isolated)
    Domain.check(
      !["link", "testMail"].includes(b.action) && b.source !== "Email",
      "Mail disabled in TEST",
    );
  if (b.action === "link") {
    const row = dataset_(ss, code).rows.find((r) => r.id === b.id);
    Domain.check(
      canEdit &&
        row && row.usage && !row.notified && !(row.snooze > ctx.today) &&
        Domain.view(row,ctx.today).status < 2 && !row.archived &&
        (row.revision || "initial") === b.rev &&
        ["notify", "confirm"].includes(b.type),
      "Expired link. Open the dashboard.",
    );
    return out({ row, profile });
  }
  if (b.action === "save") {
    Domain.check(canEdit, "Read only");
    if (b.source === "Email") {
      Domain.check(
        b.ops.length === 1 && ["notify", "confirm"].includes(b.ops[0].type),
        "Invalid email action",
      );
      ctx.source = "Email";
    }
    const ops = b.ops;
    Domain.check(
      Array.isArray(ops) && ops.length && ops.length <= 200,
      "Check selection",
    );
    for (const op of ops) {
      if (
        op.type === "undo" ||
        op.type === "revert" ||
        (op.type === "reverse" && ctx.source === "Email")
      )
        throw Error("Undo before sync or use a verified reversal");
      if (op.type === "create" && op.cid)
        Domain.check(/^(C[\w-]{1,88}|\d+)$/.test(op.cid), "Invalid group");
    }
    return out(writeBatch_(ss, code, ops, ctx, b.batch));
  }
  if (b.action === "history") {
    Domain.check(
      dataset_(ss, code, []).rows.some(
        (r) => r.cid === b.cid && (senior || !r.archived),
      ),
      "Check customer",
    );
    return out({
      events: events_(ss, code, 60, b.cid)
        .reverse(),
    });
  }
  if (b.action === "audit" && senior)
    return out({ events: events_(ss, code, 300, null, it).reverse() });
  Domain.check(it, "IT only");
  if (!isolated && b.action === "testMail") {
    sendTest_(ss, code, email, b.kind);
    return out({ ok: true });
  }
  if (b.action === "settings") return out(panel_(ss, code, R, G));
  if ((!isolated || splitTest) && b.action === "configure")
    return out(configure_(ss, code, b, email, isolated));
  throw Error("Unknown action");
}
