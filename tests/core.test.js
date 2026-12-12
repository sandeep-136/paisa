import test from "node:test";
import assert from "node:assert/strict";
import {
  categorise, splitCsvLine, parseAmount, parseDate, parseCsv,
  summarise, months, budgetStatus, monthLabel, round2,
} from "../src/core.js";

test("categorise matches merchant keywords case-insensitively", () => {
  assert.equal(categorise("SWIGGY BANGALORE"), "Food");
  assert.equal(categorise("Uber ride 12 Nov"), "Transport");
  assert.equal(categorise("BESCOM electricity"), "Bills");
  assert.equal(categorise("Salary credit"), "Income");
  assert.equal(categorise("something odd"), "Uncategorised");
  assert.equal(categorise(""), "Uncategorised");
});

test("splitCsvLine keeps quoted commas and doubled quotes", () => {
  assert.deepEqual(splitCsvLine('1, "Swiggy, Koramangala", 240'), ["1", "Swiggy, Koramangala", "240"]);
  assert.deepEqual(splitCsvLine('a,"say ""hi""",c'), ["a", 'say "hi"', "c"]);
});

test("parseAmount handles currency marks, DR/CR and brackets", () => {
  assert.equal(parseAmount("₹1,234.50"), 1234.5);
  assert.equal(parseAmount("₹1,234.50 DR"), -1234.5);
  assert.equal(parseAmount("2,000 CR"), 2000);
  assert.equal(parseAmount("(500)"), -500);
  assert.equal(parseAmount("-75.25"), -75.25);
  assert.equal(parseAmount("180", { debit: true }), -180);
  assert.equal(parseAmount("abc"), null);
  assert.equal(parseAmount(""), null);
});

test("parseDate accepts the three formats Indian banks export", () => {
  assert.equal(parseDate("2026-11-01"), "2026-11-01");
  assert.equal(parseDate("01/11/2026"), "2026-11-01");
  assert.equal(parseDate("5-12-2026"), "2026-12-05");
  assert.equal(parseDate("31/31/2026"), null);
  assert.equal(parseDate("yesterday"), null);
});

test("parseCsv finds columns by header and skips unusable rows", () => {
  const csv = [
    "Date,Description,Amount",
    "01/11/2026,Swiggy order,-245.50",
    "02/11/2026,Salary credit,25000",
    "not-a-date,broken,10",
    "04/11/2026,Zero amount,0",
  ].join("\n");
  const { rows, skipped } = parseCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(skipped, 2);
  assert.equal(rows[0].date, "2026-11-01");
  assert.equal(rows[0].category, "Food");
  assert.equal(rows[1].amount, 25000);
});

test("parseCsv reads debit and credit columns separately", () => {
  const csv = [
    "Date,Narration,Debit,Credit",
    "01/11/2026,Swiggy,245.50,",
    "02/11/2026,Stipend,,25000",
  ].join("\n");
  const { rows } = parseCsv(csv);
  assert.equal(rows[0].amount, -245.5);
  assert.equal(rows[1].amount, 25000);
});

test("parseCsv works without a header row", () => {
  const { rows } = parseCsv("01/11/2026,Swiggy,245.50");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].description, "Swiggy");
});

test("summarise counts income by category, not by sign", () => {
  const rows = parseCsv([
    "Date,Description,Amount",
    "01/11/2026,Swiggy,-245.50",
    "02/11/2026,Salary credit,25000",
    "03/11/2026,Uber ride,180",
  ].join("\n")).rows;
  const s = summarise(rows, "2026-11");
  assert.equal(s.spend, 425.5);        // a positive spend column still counts as spend
  assert.equal(s.income, 25000);
  assert.equal(s.net, 24574.5);
  assert.equal(s.count, 3);
  assert.deepEqual(s.categories.map((c) => c.name), ["Food", "Transport"]);
  assert.equal(s.categories[0].share, 57.7);
});

test("summarise ignores other months and empty months are zero", () => {
  const rows = [{ id: "1", date: "2026-10-31", description: "x", amount: -100, category: "Food" }];
  assert.equal(summarise(rows, "2026-11").spend, 0);
  assert.deepEqual(summarise(rows, "2026-11").categories, []);
  assert.equal(summarise(rows, "2026-10").spend, 100);
});

test("months lists newest first without duplicates", () => {
  const rows = [{ date: "2026-10-01" }, { date: "2026-11-02" }, { date: "2026-11-30" }];
  assert.deepEqual(months(rows), ["2026-11", "2026-10"]);
});

test("budgetStatus flags overspend and sorts by usage", () => {
  const rows = parseCsv([
    "Date,Description,Amount",
    "01/11/2026,Swiggy,-245.50",
    "03/11/2026,Uber ride,180",
  ].join("\n")).rows;
  const out = budgetStatus(rows, { Food: 300, Transport: 100, Health: 500 }, "2026-11");
  assert.equal(out[0].name, "Transport");
  assert.equal(out[0].over, true);
  assert.equal(out[0].left, -80);
  assert.equal(out[1].pct, 81.83);
  assert.equal(out[2].used, 0);
});

test("monthLabel and round2 keep the display honest", () => {
  assert.equal(monthLabel("2026-11"), "Nov 2026");
  assert.equal(round2(0.1 + 0.2), 0.3);
});
