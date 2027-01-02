// Update only changed cells. Audit and idempotency receipt share one Sheets batch.
function day_(d) {
  return Utilities.formatDate(
    d || new Date(),
    "Asia/Kuala_Lumpur",
    "yyyy-MM-dd",
  );
}
function asDay_(x) {
  return x instanceof Date && isFinite(+x) && x.getFullYear() < 10000
    ? day_(x)
    : Domain.date(String(x))
      ? String(x)
      : "";
}
function mark_(x) {
  return String(x).toUpperCase() === "TRUE";
}
function text_(v) {
  return String(v == null ? "" : v).trim();
}
function colNames_(code) {
  return {
    name: "Name",
    remark: "Remark",
    item: code !== "GREEN" ? "Filter / Service Name" : "Phone Number",
    usage: "Machine Usage",
    days: "Change Cycle (Days)",
    last: "Last Changed Date",
    approval: "Approval Status",
    notified: "Notification Status",
    archived: "Status",
    cid: "No.",
    contact: "Contacted",
    by: "Contacted By",
    snooze: "Snooze Until",
    revision: "Revision",
  };
}
function dataset_(ss, code, issues = null) {
  const split = ["RED","GREEN"].includes(code) || (code === "TEST" && typeof TEST_SPLIT_BUILD !== "undefined" && TEST_SPLIT_BUILD);
  const layout = split ? splitLayout_(ss) : null;
  const s = layout ? layout.filters : ss.getSheetByName("Sheet 1"),
    [headers, ...raw] = layout ? layout.joined : s.getDataRange().getValues();
  const names = colNames_(code),
    cols = {},
    index = new Map();
  for (const [k, h] of Object.entries(names)) {
    cols[k] = headers.findIndex(
      (v) => text_(v).toLowerCase() === h.toLowerCase(),
    );
    Domain.check(
      cols[k] >= 0 || (k === "usage" && code === "GREEN"),
      "Missing " + h + " — check setup",
    );
  }
  const rows = [], idCol=headers.indexOf("Filter ID"), dates=new Map();
  // Date formatting crosses the Apps Script service boundary. Cache per read only.
  const dateValue=value=>{
    if(!(value instanceof Date))return asDay_(value);
    const stamp=value.getTime();
    if(!dates.has(stamp))dates.set(stamp,asDay_(value));
    return dates.get(stamp);
  };
  raw.forEach((cells, i) => {
    if (!cells[cols.name]) return;
    let id = text_(cells[idCol]);
    const invalid = !/^\d+$/.test(id) || index.has(id);
    if (invalid) {
      Domain.check(
        issues,
        "Check Filter ID at row " + (i + 2) + " and sync again",
      );
      issues.push(i + 2);
      id = "unassigned-" + (i + 2);
    }
    index.set(id, layout ? layout.filterRows.get(id) : i + 2);
    const r = { id };
    for (const k in cols){
      const v=cells[cols[k]];
      r[k]=k==="last" || ((k==="contact"||k==="snooze") && v instanceof Date)
        ?dateValue(v):text_(v);
    }
    r.days = Number(r.days) || 0;
    r.notified = mark_(r.notified);
    r.usage = code === "GREEN" || mark_(r.usage);
    r.archived = r.archived.toUpperCase() === "ARCHIVED";
    if (!/^\d+$/.test(r.cid)) {
      Domain.check(issues, "Check customer No. at row " + (i + 2));
      if (!invalid) issues.push(i + 2);
      r.cid = "unknown-" + (i + 2);
    }
    rows.push(r);
  });
  if (layout) {
    for (const k in cols)
      cols[k] = layout.headers.findIndex(h=>text_(h).toLowerCase()===(k==="cid"?"Customer No.":names[k]).toLowerCase());
    return { s, headers: layout.headers, index, cols, rows, raw, layout };
  }
  return { s, headers, index, cols, rows, raw };
}
function cell_(sheetId, row, col, value, formula = false) {
  const userEnteredValue = formula
    ? { formulaValue: value }
    : typeof value === "number"
      ? { numberValue: value }
      : typeof value === "boolean"
        ? { boolValue: value }
        : { stringValue: String(value) };
  return {
    updateCells: {
      start: { sheetId, rowIndex: row - 1, columnIndex: col },
      rows: [{ values: [{ userEnteredValue }] }],
      fields: "userEnteredValue",
    },
  };
}
function writeBatch_(ss, code, ops, ctx, batch, checkedSet = null) {
  const audit = ss.getSheetByName("_Audit_Log"),
    last = audit.getLastRow();
  Domain.check(
    audit.getRange(1, 16).getValue() === "Operation",
    "Review audit setup first",
  );
  Domain.check(/^[a-f0-9-]{36}$/.test(batch), "Missing batch reference");
  if (
    last > 1 &&
    audit
      .getRange(2, 11, last - 1, 1)
      .createTextFinder(batch)
      .matchEntireCell(true)
      .findNext()
  )
    return { reload: true };
  const set = checkedSet || dataset_(ss, code),
    { s, headers, cols, index } = set,
    sheetId = s.getSheetId();
  if (ops.some((op) => op.type === "reverse")) {
    Domain.check(ops.length === 1 && ops[0].group, "Retry undo separately");
    const { target, group } = ops[0];
    const receipts = audit
      .getDataRange()
      .getValues()
      .filter((r) => r[10] === target && r[15] === group && r[1] === ctx.email);
    Domain.check(receipts.length, "No reversible edits");
    ops = receipts.reverse().map((r) => {
      const base = JSON.parse(r[8]),
        prior = JSON.parse(r[7]);
      return {
        type: "revert",
        id: base.id,
        base,
        values: prior.id ? prior : { archived: true, notified: true },
      };
    });
  }
  const { changes, rows: updatedRows } = Domain.apply(set.rows, ops,
    set.layout ? { ...ctx, maxCustomerNo: set.layout.maxCustomerNo } : ctx);
  const requests = [],
    events = [],
    delta = new Map();
  if (set.layout) splitCustomerWrites_(set.layout, changes, requests);
  const groupFields = new Map();
  for (const r of updatedRows) {
    if (r.archived || set.layout) continue;
    const v = JSON.stringify([r.name, r.remark]);
    if (
      groupFields.has(r.cid) &&
      groupFields.get(r.cid) !== v &&
      changes.some(
        (c) =>
          c.after.cid === r.cid &&
          (!c.before ||
            c.after.name !== c.before.name ||
            c.after.remark !== c.before.remark),
      )
    )
      throw Error("Customer details conflict · refresh first");
    groupFields.set(r.cid, v);
  }
  let row = s.getLastRow();
  const serial = (day) => Date.parse(day) / 86400000 + 25569;
  for (const change of changes) {
    const { before, after: r, type, reason } = change;
    if (!index.has(r.id)) index.set(r.id, ++row);
    const n = index.get(r.id);
    const put = (col, value, formula) => {
      Domain.check(col >= 0, "Column missing");
      requests.push(cell_(sheetId, n, col, value, formula));
    };
    if (!before) put(headers.indexOf("Filter ID"), Number(r.id));
    r.revision = batch;
    for (const k in cols) {
      if (
        cols[k] < 0 ||
        k === "archived" ||
        (before && before[k] === r[k] && k !== "revision" && k !== "cid")
      )
        continue;
      if (k === "last") {
        put(cols.last, serial(r.last));
      } else put(cols[k], k === "cid" ? Number(r[k]) : r[k]);
    }
    if (r.archived) put(cols.archived, "Archived");
    else if (
      !before ||
      before.last !== r.last ||
      before.days !== r.days ||
      before.archived
    ) {
      const ref = (i) => columnToLetter_(i + 1) + n;
      const next = headers.indexOf("Next Change Date"),
        notify = headers.indexOf("Notification Date");
      Domain.check(next >= 0 && notify >= 0, "Check date columns");
      const sum = "INT(" + ref(cols.last) + ")+" + ref(cols.days);
      put(next, "=" + sum + "-MAX(0,WEEKDAY(" + sum + ",2)-5)", true);
      put(notify, "=" + ref(next) + "-14", true);
      put(
        cols.archived,
        "=IF(TODAY()<" +
          ref(notify) +
          ',"Normal",IF(TODAY()<=' +
          ref(next) +
          ',"Pending Notification","REPLACEMENT REQUIRED"))',
        true,
      );
      for (const j of [cols.last, next, notify])
        requests.push({
          repeatCell: {
            range: {
              sheetId,
              startRowIndex: n - 1,
              endRowIndex: n,
              startColumnIndex: j,
              endColumnIndex: j + 1,
            },
            cell: {
              userEnteredFormat: {
                numberFormat: { type: "DATE", pattern: "yyyy-mm-dd" },
              },
            },
            fields: "userEnteredFormat.numberFormat",
          },
        });
    }
    if (before && r.archived !== before.archived)
      requests.push({
        updateDimensionProperties: {
          range: { sheetId, dimension: "ROWS", startIndex: n - 1, endIndex: n },
          properties: { hiddenByUser: r.archived },
          fields: "hiddenByUser",
        },
      });
    const action =
      {
        notify: "MARK_NOTIFIED",
        confirm: "CONFIRM_DONE",
        create: "BATCH_CREATE",
        update: "BATCH_UPDATE",
        archive: "DELETE_HIDE",
        request: "REQ_DELETE",
        approve: "APPROVE_DELETE",
        reject: "REJECT_DELETE",
      }[type] || type.toUpperCase();
    const log = [
      Utilities.formatDate(
        new Date(),
        "Asia/Kuala_Lumpur",
        "yyyy-MM-dd HH:mm:ss",
      ),
      ctx.email,
      ctx.role,
      r.id,
      r.name,
      action,
      reason,
      JSON.stringify(before || {}),
      JSON.stringify(r),
      String(n),
      batch,
      ctx.source,
      r.cid,
      type,
      ctx.actor,
      change.group,
    ];
    events.push({
      values: log.map((v) => ({
        userEnteredValue: { stringValue: String(v) },
      })),
    });
    delta.set(r.id, r);
  }
  if (events.length) {
    if (row > s.getMaxRows())
      requests.unshift({
        appendDimension: {
          sheetId,
          dimension: "ROWS",
          length: row - s.getMaxRows(),
        },
      });
    requests.push({
      appendCells: {
        sheetId: audit.getSheetId(),
        rows: events,
        fields: "userEnteredValue",
      },
    });
    Sheets.Spreadsheets.batchUpdate({ requests }, ss.getId());
  }
  // One customer cell can affect any number of siblings, including archived rows.
  if (set.layout && changes.some(({before,after}) => before &&
      (before.name !== after.name || before.remark !== after.remark)))
    return { reload: true };
  return { delta: Array.from(delta.values()) };
}
function events_(ss, code, limit=Infinity, customer=null, auditDetails=false) {
  const audit=ss.getSheetByName("_Audit_Log"), events=[];
  let end=audit.getLastRow();
  // Preserve exact latest-N semantics even with gaps and legacy audit rows.
  // Fetch metadata only. Reports without a limit retain the complete history.
  while(end>1 && events.length<limit){
    const n=Math.min(end-1,limit===Infinity?end-1:Math.max(512,limit-events.length));
    const start=end-n+1;
    const entries=audit.getRange(start,11,n,6).getValues();
    const keys=audit.getRange(start,1,n,auditDetails?7:4).getValues();
    for(let i=n-1;i>=0 && events.length<limit;i--){
      const [batch,source,cid,type,actor]=entries[i];
      if(!type || (customer!==null && String(cid)!==customer))continue;
      const [time,email,role,id,name,,reason]=keys[i];
      events.push({sheet:code,time:String(time),actor:actor||email,id:String(id),
        ...(auditDetails?{role:String(role||""),name:String(name||""),reason:String(reason||"")} : {}),
        type,source,cid:String(cid),batch});
    }
    end-=n;
  }
  return events.reverse();
}
function columnToLetter_(c) {
  let s = "";
  while (c > 0) {
    c--;
    s = String.fromCharCode(65 + (c % 26)) + s;
    c = Math.floor(c / 26);
  }
  return s;
}
