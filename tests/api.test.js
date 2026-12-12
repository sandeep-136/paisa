import test from "node:test";
import assert from "node:assert/strict";
import { createApi } from "../src/api.js";
import { memoryStore } from "../src/repo.js";

const CSV = [
  "Date,Description,Amount",
  "01/11/2026,Swiggy order,-245.50",
  "02/11/2026,Salary credit,25000",
  "03/11/2026,Uber ride,180",
  "05/12/2026,BigBasket,1500",
].join("\n");

function api() { return createApi(memoryStore()); }

test("import reads rows, then transactions lists them newest first", async () => {
  const call = api();
  const res = await call("POST", "/api/import", { csv: CSV });
  assert.equal(res.imported, 4);
  assert.equal(res.skipped, 0);
  const list = await call("GET", "/api/transactions");
  assert.equal(list.transactions.length, 4);
  assert.deepEqual(list.months, ["2026-12", "2026-11"]);
  assert.equal(list.transactions[0].date, "2026-12-05");
});

test("import is idempotent: the same file twice adds nothing", async () => {
  const call = api();
  await call("POST", "/api/import", { csv: CSV });
  const again = await call("POST", "/api/import", { csv: CSV });
  assert.equal(again.imported, 0);
  assert.equal(again.duplicates, 4);
});

test("filters work by month, category and text", async () => {
  const call = api();
  await call("POST", "/api/import", { csv: CSV });
  assert.equal((await call("GET", "/api/transactions", null, { month: "2026-11" })).transactions.length, 3);
  assert.equal((await call("GET", "/api/transactions", null, { category: "Food" })).transactions.length, 1);
  assert.equal((await call("GET", "/api/transactions", null, { q: "uber" })).transactions.length, 1);
});

test("editing a category persists and changes the summary", async () => {
  const call = api();
  await call("POST", "/api/import", { csv: CSV });
  const before = await call("GET", "/api/summary", null, { month: "2026-11" });
  const food = before.categories.find((c) => c.name === "Food");
  assert.equal(food.amount, 245.5);
  const row = before ? (await call("GET", "/api/transactions", null, { month: "2026-11" })).transactions.find((t) => t.category === "Food") : null;
  await call("PATCH", "/api/transactions", { id: row.id, category: "Groceries" });
  const after = await call("GET", "/api/summary", null, { month: "2026-11" });
  assert.equal(after.categories.find((c) => c.name === "Groceries").amount, 245.5);
  assert.equal(after.categories.find((c) => c.name === "Food"), undefined);
});

test("summary picks the latest month when none is asked for", async () => {
  const call = api();
  await call("POST", "/api/import", { csv: CSV });
  const s = await call("GET", "/api/summary");
  assert.equal(s.month, "2026-12");
  assert.equal(s.spend, 1500);
});

test("budgets save, validate and show up in the summary", async () => {
  const call = api();
  await call("POST", "/api/import", { csv: CSV });
  await call("PUT", "/api/budgets", { budgets: { Food: 300, Transport: 100, Bad: "x", Negative: -5 } });
  const saved = await call("GET", "/api/budgets");
  assert.deepEqual(saved.budgets, { Food: 300, Transport: 100 });
  const s = await call("GET", "/api/summary", null, { month: "2026-11" });
  const transport = s.budgets.find((b) => b.name === "Transport");
  assert.equal(transport.over, true);
  assert.equal(transport.left, -80);
});

test("adding a transaction by hand needs a date and a number", async () => {
  const call = api();
  const row = await call("POST", "/api/transactions", { date: "2026-12-01", description: "Chai", amount: -20, category: "Food" });
  assert.equal(row.amount, -20);
  await assert.rejects(() => call("POST", "/api/transactions", { description: "no date" }), /date and a numeric amount/);
});

test("export returns everything and reset empties it", async () => {
  const call = api();
  await call("POST", "/api/import", { csv: CSV });
  await call("PUT", "/api/budgets", { budgets: { Food: 300 } });
  const dump = await call("GET", "/api/export");
  assert.equal(dump.transactions.length, 4);
  assert.deepEqual(dump.budgets, { Food: 300 });
  await call("POST", "/api/reset");
  assert.equal((await call("GET", "/api/transactions")).transactions.length, 0);
  assert.deepEqual((await call("GET", "/api/budgets")).budgets, {});
});

test("an unknown route is a 404, a bad payload a 400", async () => {
  const call = api();
  await assert.rejects(() => call("GET", "/api/nope"), (e) => e.status === 404);
  await assert.rejects(() => call("PATCH", "/api/transactions", { id: "missing", category: "Food" }), (e) => e.status === 400);
});
