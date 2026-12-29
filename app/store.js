import D from "./domain.js";
export const $ = (id) => document.getElementById(id);
export const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (s) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        s
      ],
  );
export const localDay = () =>
  new Date(Date.now() + 28800000).toISOString().slice(0, 10);
export async function api(action, data = {}, observe = ()=>{}) {
  if (location.protocol === "file:") throw Error("Offline demo");
  const res = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...data, action }),
    signal: AbortSignal.timeout(35000),
  });
  const timing=res.headers.get("Server-Timing");
  let body;
  try {
    body = await res.json();
  } catch {
    throw Error("Sign in again or check connection");
  }
  observe(timing,body?._betaTiming);
  if(body)delete body._betaTiming;
  if (body.error || !res.ok)
    throw Object.assign(Error(body.error || "Connection failed"), {
      permanent: !body.retry && res.status < 500,
    });
  return body;
}
export const testProfile = {
  actor: "Demo user",
  email: "test@example.invalid",
  role: "IT",
  canEdit: true,
  admin: true,
  senior: true,
  it: true,
  mode: "Test",
  sheets: [],
  today: localDay(),
  print: "0,1",
  options: {
    redFilter: ["Carbon", "RO", "Sediment"],
    cycles: [90, 180, 365],
    filterCycles: { Carbon: 180, RO: 365, Sediment: 90 },
  },
};
export function fixtures() {
  const names = [
    "Orchard House Community Management",
    "Northlight Studio",
    "Willow Court",
    "Aster Works",
    "Lakeview Office",
    "West Park",
    "Pearl Café",
    "Meadow Square",
    "Vista Hall",
    "Harbour Point",
  ];
  return Array.from({ length: 18 }, (_, i) => ({
    id: String(i + 1),
    cid: String(1 + Math.floor(i / 2) + (i === 17 ? 1 : 0)),
    name: names[i === 17 ? 9 : Math.floor(i / 2)],
    remark: i < 2 ? "Call after 2 PM" : "",
    item: testProfile.options.redFilter[i % 3],
    last: D.add(localDay(), -204 + i * 4),
    days: 180,
    usage: true,
    archived: false,
    notified: false,
    by: "",
    contact: "",
    snooze: "",
    approval: "",
    revision: "",
  }));
}
let database;
async function storage(key, data, previous) {
  database ??= await new Promise((resolve, reject) => {
    const r = indexedDB.open("itsaso-phase2", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("state");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return new Promise((resolve, reject) => {
    const tx = database.transaction(
        "state",
        data === undefined ? "readonly" : "readwrite",
      ),
      s = tx.objectStore("state");
    // Compare and write inside one transaction. A stale tab must never
    // replace the offline queue belonging to another tab.
    if (previous !== undefined) {
      const check = s.get(key);
      check.onsuccess = () => {
        if (JSON.stringify(check.result || []) !== previous) {
          reject(Object.assign(Error("Queue changed in another tab. Reload to resume."), { permanent: true }));
          tx.abort();
        } else s.put(data, key);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      return;
    }
    const r =
      data === undefined
        ? s.get(key)
        : data === null
          ? s.delete(key)
          : s.put(data, key);
    tx.oncomplete = () => resolve(r.result);
    tx.onabort = () => reject(tx.error);
  });
}
export const cache = storage;
export async function purgeSnapshots() {
  await storage("check");
  return new Promise((resolve, reject) => {
    const tx = database.transaction("state", "readwrite"),
      store = tx.objectStore("state");
    const r = store.openCursor();
    r.onsuccess = () => {
      const c = r.result;
      if (c) {
        if (c.key.startsWith("snapshot:")) c.delete();
        c.continue();
      }
    };
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
}
export function queue(key, send, onStatus, onCommit, delay = () => 10) {
  let list = [],
    timer,
    deadline = 0,
    busy = false,
    reviewing = false,
    updating = false,
    staging = 0,
    wait = 1000,
    halted = false,
    first = 0;
  let previous = "[]", chain = Promise.resolve();
  const save = () => {
    if (key === null) return Promise.resolve();
    const snapshot = structuredClone(list);
    const write = chain.then(async () => {
      await storage(key, snapshot, previous);
      previous = JSON.stringify(snapshot);
    });
    chain = write.catch(() => {});
    return write;
  };
  const status = (msg) =>
    onStatus(
      msg,
      list.flatMap((p) => p.ops),
    );
  function schedule(ms) {
    clearTimeout(timer);
    deadline = Date.now() + ms;
    timer = setTimeout(flush, ms);
  }
  async function flush() {
    if (busy || reviewing || updating || staging || !list.length || halted) return;
    clearTimeout(timer);
    deadline = 0;
    busy = true;
    first = 0;
    const batch = list[0];
    batch.sent = true;
    status("Saving…");
    try {
      await save();
      const reply = await send(batch);
      await onCommit(reply, batch);
      list.shift();
      try {
        await save();
      } catch (error) {
        list.unshift(batch);
        throw error;
      }
      wait = 1000;
      status(list.length ? "Pending" : "");
    } catch (e) {
      halted = !!e.permanent;
      status(halted ? e.message : "Waiting to sync");
      wait = Math.min(60000, wait * 2);
    } finally {
      busy = false;
      if (list.length && !halted) schedule(wait);
    }
  }
  return {
    async restore() {
      list = (await storage(key)) || [];
      previous = JSON.stringify(list);
      if (list.length) {
        status("Resuming…");
        schedule(100);
      }
    },
    // Lost acknowledgements must retry with their original, immutable payload.
    beginReview() {
      if (busy || staging || updating || reviewing || halted || !list.length ||
          list.some(b=>b.sent || b.ops.some(op=>op.type==="reverse"))) return false;
      reviewing=true;
      clearTimeout(timer);
      status("Reviewing");
      return true;
    },
    endReview() {
      if(!reviewing)return;
      reviewing=false;
      if(list.length && !halted) schedule(Math.max(1000,Number(delay())*1000));
      status(halted?"Waiting to sync":list.length?"Pending":"");
    },
    get reviewing(){return reviewing},
    async removeDrafts(remove,validate) {
      if(!reviewing || busy || updating || staging || list.some(b=>b.sent))throw Error("Cannot change this batch");
      const before=list;
      const next=list.map(b=>({...b,ops:b.ops.filter(op=>!remove.has(op))})).filter(b=>b.ops.length);
      const remaining=next.flatMap(b=>b.ops);
      if(remaining.length)validate(remaining);
      updating=true;
      list=next;
      try{await save()}catch(err){list=before;halted=true;throw err}
      finally{updating=false}
      if(!list.length){first=0;clearTimeout(timer)}
      status(list.length?"Reviewing":"");
    },
    get seconds() {
      return busy || reviewing || halted || !list.length
        ? 0
        : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    },
    get pending() {
      return !!list.length || busy;
    },
    get blocked() {
      return halted;
    },
    async push(ops) {
      if (reviewing || updating) throw Error("Finish reviewing changes first");
      if (halted) throw Error("Resolve sync first");
      const tail = list.at(-1);
      const batch =
        tail &&
        !tail.sent &&
        ops[0].type !== "reverse" &&
        tail.ops[0].type !== "reverse" &&
        tail.ops.length + ops.length <= 100 &&
        JSON.stringify([tail.ops, ops]).length < 110000
          ? tail
          : { ops: [], batch: crypto.randomUUID(), sent: false };
      if (batch !== tail) list.push(batch);
      staging++;
      batch.ops.push(...ops);
      try {
        await save();
      } catch (err) {
        batch.ops.splice(-ops.length);
        if (!batch.ops.length) list.pop();
        throw err;
      } finally {
        staging--;
        if(!staging && list.length && !busy && !halted && !reviewing) schedule(Math.max(0,deadline-Date.now()));
      }
      first ||= Date.now();
      schedule(
        Math.max(
          0,
          Math.min(
            Math.min(60, Math.max(1, Number(delay()) || 10)) * 1000,
            first + 60000 - Date.now(),
          ),
        ),
      );
      status(busy ? "Saving…" : "Pending");
      return { batch, ops };
    },
    async cancel({ batch, ops }) {
      if(reviewing || updating || staging)throw Error("Finish reviewing changes first");
      if (
        batch.sent ||
        list.at(-1) !== batch ||
        batch.ops.at(-1) !== ops.at(-1)
      )
        return false;
      batch.ops.splice(-ops.length);
      if (!batch.ops.length) list.pop();
      if (!list.length) {
        first = 0;
        clearTimeout(timer);
      }
      try {
        await save();
      } catch (error) {
        if (list.at(-1) !== batch) list.push(batch);
        batch.ops.push(...ops);
        halted = true;
        status(error.message);
        throw error;
      }
      status(list.length ? "Pending" : "");
      return true;
    },
    retry() {
      if(reviewing || updating)return;
      halted = false;
      return flush();
    },
    async discard() {
      if (!busy && halted) {
        const pending = list;
        list = [];
        try { await save(); } catch (error) { list = pending; throw error; }
        halted = false;
        status("");
      }
    },
  };
}

// A shared edit affects every sibling, including archived filters. On a stale
// first read, repeat only the read. Never submit a new write to force a match.
export async function afterSaveRead(read, ops) {
  const shared = new Map();
  for (const { type, base, values } of ops) {
    if (type !== "update" || !base) continue;
    for (const key of ["name", "remark"]) {
      if (typeof values?.[key] !== "string") continue;
      if (!shared.has(base.cid)) shared.set(base.cid, {});
      shared.get(base.cid)[key] = values[key];
    }
  }
  const matches = ({ rows }) => [...shared].every(([cid, fields]) => {
    const siblings = rows.filter(row => row.cid === cid);
    return siblings.length && siblings.every(row =>
      Object.entries(fields).every(([key, value]) => row[key] === value));
  });
  let result = await read();
  if (!matches(result)) result = await read();
  return { result, mismatch: !matches(result) };
}
