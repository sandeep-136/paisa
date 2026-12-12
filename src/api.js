/* A small router over the store: the UI calls fetch-style paths, so the screens
   do not know whether the data came from IndexedDB or from the test Map.
   Routes: GET/POST/DELETE /api/transactions, GET /api/summary, GET/PUT /api/budgets,
   POST /api/import, GET /api/export, POST /api/reset. */
import { parseCsv, summarise, months, budgetStatus, monthKey } from "./core.js";

export function createApi(store) {
  async function rows() { return store.all("transactions"); }

  async function budgets() {
    const row = await store.get("budgets", "current");
    return (row && row.byCategory) || {};
  }

  const routes = {
    async "GET /api/transactions"(q) {
      let list = await rows();
      if (q.month) list = list.filter((r) => monthKey(r.date) === q.month);
      if (q.category) list = list.filter((r) => r.category === q.category);
      if (q.q) {
        const needle = String(q.q).toLowerCase();
        list = list.filter((r) => r.description.toLowerCase().includes(needle));
      }
      list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      return { transactions: list, months: months(await rows()) };
    },
    async "POST /api/transactions"(q, body) {
      if (!body || !body.date || typeof body.amount !== "number") throw new Error("date and a numeric amount are required");
      const row = { id: body.id || `t-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    date: body.date, description: String(body.description || "").slice(0, 200),
                    amount: body.amount, category: body.category || "Uncategorised" };
      await store.put("transactions", row);
      return row;
    },
    async "PATCH /api/transactions"(q, body) {
      const row = await store.get("transactions", body.id);
      if (!row) throw new Error("no such transaction");
      const next = { ...row, category: body.category || row.category };
      await store.put("transactions", next);
      return next;
    },
    async "DELETE /api/transactions"(q, body) {
      await store.del("transactions", body.id);
      return { deleted: body.id };
    },
    async "GET /api/summary"(q) {
      const all = await rows();
      const month = q.month || months(all)[0] || new Date().toISOString().slice(0, 7);
      return { ...summarise(all, month), budgets: budgetStatus(all, await budgets(), month), months: months(all) };
    },
    async "GET /api/budgets"() { return { budgets: await budgets() }; },
    async "PUT /api/budgets"(q, body) {
      const clean = {};
      Object.entries(body.budgets || {}).forEach(([k, v]) => {
        const n = Number(v);
        if (k && Number.isFinite(n) && n >= 0) clean[k] = n;
      });
      await store.put("budgets", { id: "current", byCategory: clean });
      return { budgets: clean };
    },
    async "POST /api/import"(q, body) {
      const { rows: parsed, skipped } = parseCsv(body.csv || "");
      const existing = await rows();
      const seen = new Set(existing.map((r) => r.id));
      const fresh = parsed.filter((r) => !seen.has(r.id));
      await store.putMany("transactions", fresh);
      return { imported: fresh.length, skipped, duplicates: parsed.length - fresh.length };
    },
    async "GET /api/export"() {
      return { exported_at: new Date().toISOString(), transactions: await rows(), budgets: await budgets() };
    },
    async "POST /api/reset"() {
      await store.clear("transactions");
      await store.clear("budgets");
      return { cleared: true };
    },
  };

  return async function call(method, path, body, query) {
    const key = `${method.toUpperCase()} ${path}`;
    const handler = routes[key];
    if (!handler) {
      const err = new Error(`no route for ${key}`);
      err.status = 404;
      throw err;
    }
    try {
      return await handler(query || {}, body || {});
    } catch (e) {
      e.status = e.status || 400;
      throw e;
    }
  };
}
