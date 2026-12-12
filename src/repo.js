/* Storage behind the API. One interface, two stores: IndexedDB in the browser,
   a Map in the tests, so every route can be tested without a browser. */

export function memoryStore() {
  const data = new Map();
  return {
    async all(kind) { return [...(data.get(kind) || new Map()).values()].map((v) => ({ ...v })); },
    async get(kind, id) { const v = (data.get(kind) || new Map()).get(id); return v ? { ...v } : null; },
    async put(kind, row) {
      if (!data.has(kind)) data.set(kind, new Map());
      data.get(kind).set(row.id, { ...row });
      return { ...row };
    },
    async putMany(kind, rows) {
      if (!data.has(kind)) data.set(kind, new Map());
      const m = data.get(kind);
      rows.forEach((r) => m.set(r.id, { ...r }));
      return rows.length;
    },
    async del(kind, id) { return (data.get(kind) || new Map()).delete(id); },
    async clear(kind) { data.delete(kind); },
  };
}

export function idbStore(dbName = "paisa") {
  let dbp = null;
  const KINDS = ["transactions", "budgets", "settings"];
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        KINDS.forEach((k) => { if (!db.objectStoreNames.contains(k)) db.createObjectStore(k, { keyPath: "id" }); });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }
  function tx(kind, mode) {
    return open().then((db) => db.transaction(kind, mode).objectStore(kind));
  }
  function wrap(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return {
    async all(kind) { return wrap((await tx(kind, "readonly")).getAll()); },
    async get(kind, id) { return (await wrap((await tx(kind, "readonly")).get(id))) || null; },
    async put(kind, row) { await wrap((await tx(kind, "readwrite")).put(row)); return row; },
    async putMany(kind, rows) {
      const store = await tx(kind, "readwrite");
      rows.forEach((r) => store.put(r));
      return new Promise((resolve, reject) => {
        store.transaction.oncomplete = () => resolve(rows.length);
        store.transaction.onerror = () => reject(store.transaction.error);
      });
    },
    async del(kind, id) { await wrap((await tx(kind, "readwrite")).delete(id)); return true; },
    async clear(kind) { await wrap((await tx(kind, "readwrite")).clear()); return true; },
  };
}
