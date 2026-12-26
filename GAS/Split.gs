// M1. Pure transformations on Sheets API UNFORMATTED_VALUE arrays.
// No sheet writes. Read formulas as cached values for reconciliation only.
function splitPlan_(source, service, options = {}) {
  if (!["RED", "GREEN", "TEST"].includes(service)) throw Error("Unknown service");
  const [header, ...rows] = source;
  const names = header.map(x => String(x || "").trim());
  const fid = names.indexOf("Filter ID");
  const green = service === "GREEN";
  const required = ["Name", "Remark", "Last Changed Date", "Change Cycle (Days)",
    "Next Change Date", "Notification Date", "Status", "Notification Status",
    ...(green ? ["Phone Number"] : ["Filter / Service Name", "Machine Usage"])];
  if (!["No.", "ID", "第 1 列", ""].includes(names[0]) ||
      required.some(x => !names.includes(x)) ||
      new Set(names).size !== names.length || names.includes("Customer No.") ||
      (service === "TEST" && fid < 1)) throw Error("Unexpected source columns");
  const name = names.indexOf("Name"), note = names.indexOf("Remark");
  const kept = names.map((_, i) => i).filter(i => ![0, name, note, fid].includes(i));
  const customers = [["No.", "Name", "Remark"]];
  const filters = [["Filter ID", "Customer No.", ...kept.map(i => names[i])]];
  const people = new Map(), ids = new Set(), candidates = new Map();
  const reserved = [], review = [], mapping = [], variants = [];
  const key = x => String(x).trim().toLowerCase();
  const valid = x => /^[1-9]\d*$/.test(String(x)) && Number.isSafeInteger(Number(x));
  const empty = x => x == null || x === "";
  rows.forEach((row, index) => {
    const n = index + 2;
    if (row.slice(names.length).some(x => !empty(x))) throw Error("Extra data at " + n);
    if (empty(row[name]) || !key(row[name])) {
      if (row.slice(1).some(x => !empty(x))) throw Error("Unnamed data at " + n);
      if (!empty(row[0])) reserved.push(n);
      return;
    }
    const id = row[fid < 0 ? 0 : fid];
    if (!valid(id) || ids.has(String(id))) throw Error("Check Filter ID at " + n);
    ids.add(String(id));
    // Legacy GREEN numbers can change when someone removes a row.
    // Never infer a cross-version identity or merge by name.
    const cid = fid >= 0 ? row[0] : (options.customerByFilter?.[id] ?? id);
    if (!valid(cid)) throw Error("Check No. at " + n);
    const k = String(cid), prior = people.get(k);
    const remark = row[note] ?? "";
    if (prior) {
      if (key(prior[1]) !== key(row[name]) || prior[2] !== remark)
        throw Error("Conflicting customer details at " + n);
      if (prior[1] !== row[name]) variants.push(n);
    } else {
      const person = [cid, row[name], remark];
      customers.push(person);
      people.set(k, person);
    }
    const group = candidates.get(key(row[name])) || new Set();
    group.add(k);
    candidates.set(key(row[name]), group);
    const last = row[names.indexOf("Last Changed Date")];
    if (!Number.isFinite(last) || last <= 0 || last >= 2958466)
      review.push({ row: n, field: "Last Changed Date" });
    const days = Number(row[names.indexOf("Change Cycle (Days)")]);
    if (!Number.isInteger(days) || days < 1 || days > 36500)
      review.push({ row: n, field: "Change Cycle (Days)" });
    filters.push([id, cid, ...kept.map(i => row[i] ?? "")]);
    mapping.push({ row: n, id, cid });
  });
  const sameName = [...candidates.values()].filter(s => s.size > 1).map(s => [...s]);
  return { customers, filters, mapping, reserved, variants, sameName, review };
}

// Join by stable keys, never by worksheet position. Used for emergency edits too.
function joinSplit_(customers, filters) {
  if (JSON.stringify(customers[0]) !== JSON.stringify(["No.", "Name", "Remark"]) ||
      filters[0][0] !== "Filter ID" || filters[0][1] !== "Customer No." ||
      new Set(filters[0]).size !== filters[0].length ||
      filters[0].some(h => ["Name", "Remark", "No."].includes(h)))
    throw Error("Unexpected split columns");
  const people = new Map(), ids = new Set();
  const rows = [["No.", "Name", "Remark", ...filters[0].slice(2), "Filter ID"]];
  const valid = v => /^[1-9]\d*$/.test(String(v)) && Number.isSafeInteger(Number(v));
  const blank = row => row.every(x => x == null || x === "");
  customers.slice(1).forEach((row, i) => {
    if (blank(row)) return;
    const [cid, name, note] = row;
    if (!valid(cid) || !String(name ?? "").trim() || people.has(String(cid)))
      throw Error("Check Customers row " + (i + 2));
    people.set(String(cid), [cid, name, note ?? ""]);
  });
  filters.slice(1).forEach((row, i) => {
    if (blank(row)) return;
    const [id, cid] = row;
    const person = people.get(String(cid));
    if (!valid(id) || ids.has(String(id)) || !person || row.length > filters[0].length)
      throw Error("Check Filters row " + (i + 2));
    ids.add(String(id));
    rows.push([...person, ...filters[0].slice(2).map((_, j) => row[j + 2] ?? ""), id]);
  });
  return rows;
}

function verifySplit_(source, plan) {
  const [h, ...rows] = joinSplit_(plan.customers, plan.filters);
  const byId = new Map(rows.map(r => [String(r[h.indexOf("Filter ID")]), r]));
  const sourceRows = new Set();
  for (let i = 1; i < source.length; i++)
    if (source[i][source[0].indexOf("Name")]) sourceRows.add(i + 1);
  for (const { row, id, cid } of plan.mapping) {
    const actual = byId.get(String(id)), old = source[row - 1];
    if (!sourceRows.delete(row) || !actual || String(actual[0]) !== String(cid) ||
        String(old[Math.max(0, source[0].indexOf("Filter ID"))]) !== String(id) ||
        (source[0].includes("Filter ID") && String(old[0]) !== String(cid)))
      throw Error("Mapping mismatch at " + row);
    byId.delete(String(id));
    for (let j = 1; j < source[0].length; j++) {
      const field = source[0][j], a = actual[h.indexOf(field)], b = old[j] ?? "";
      if (field === "Name" && plan.variants.includes(row) &&
          String(a).trim().toLowerCase() === String(b).trim().toLowerCase()) continue;
      if (a !== b) throw Error("Field mismatch at row " + row + " column " + (j + 1));
    }
  }
  if (sourceRows.size || byId.size ||
      new Set(plan.mapping.map(m => String(m.cid))).size !== plan.customers.length - 1)
    throw Error("Row count mismatch");
  return rows.length;
}

// Only used in the explicitly enabled TEST build. Preserve physical row numbers
// independently of sort order, sparse rows and edits made during an outage.
function splitLayout_(ss) {
  const customers = ss.getSheetByName("Customers"), filters = ss.getSheetByName("Filters");
  Domain.check(customers && filters, "Missing TEST split tables");
  const c = customers.getDataRange().getValues(), f = filters.getDataRange().getValues();
  const joined = joinSplit_(c, f), people = new Map(), filterRows = new Map();
  let maxCustomerNo = 0;
  c.slice(1).forEach(([id,name,remark],i) => {
    if (!id) return;
    maxCustomerNo = Math.max(maxCustomerNo, Number(id));
    people.set(String(id), { n:i+2, name:text_(name), remark:text_(remark) });
  });
  f.slice(1).forEach(([id],i) => {
    if (id) filterRows.set(String(id), i+2);
  });
  for (const h of ["Next Change Date","Notification Date","Status"])
    Domain.check(f[0].includes(h), "Missing " + h);
  return {customers,filters,joined,headers:f[0],people,filterRows,maxCustomerNo};
}

function splitCustomerWrites_(layout, changes, requests) {
  const {customers,people} = layout, sid = customers.getSheetId();
  const writes = new Map();
  let end = customers.getLastRow();
  for (const {before,after} of changes) {
    const id = after.cid;
    Domain.check(Number.isSafeInteger(+id) && Number.isSafeInteger(+after.id),
      "Number too large");
    if (!people.has(id)) {
      Domain.check(!before, "Missing customer");
      people.set(id,{n:++end});
      requests.push(cell_(sid,end,0,Number(id)));
    }
    const person = people.get(id);
    for (const [k,col] of [["name",1],["remark",2]]) {
      if (before && before[k] === after[k]) continue;
      const key = id + ":" + k;
      if (!before && person[k] !== undefined)
        Domain.check(after[k] === (writes.get(key)?.value ?? person[k]), "Customer changed");
      if (writes.has(key) && writes.get(key).value !== after[k]) {
        // A second edit before autosave starts from the first shared value.
        Domain.check(before && before[k] === writes.get(key).value,
          "Conflicting shared customer edits");
      }
      writes.set(key,{n:person.n,col,value:after[k],filter:after.id});
    }
  }
  for (const {n,col,value} of writes.values()) requests.push(cell_(sid,n,col,value));
  const extra = end - customers.getMaxRows();
  if (extra > 0) requests.unshift({appendDimension:{sheetId:sid,dimension:"ROWS",length:extra}});
}
