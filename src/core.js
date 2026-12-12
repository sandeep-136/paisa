/* Paisa core: parsing, categorising, aggregating.
   Pure functions, no DOM and no storage, so node can test every number. */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/* Merchant keyword rules, checked in order against the lowercased description.
   First match wins, so put the specific rules above the general ones. */
export const RULES = [
  ["Food", ["swiggy", "zomato", "restaurant", "cafe", "coffee", "dominos", "bakery", "hotel", "canteen", "eat"]],
  ["Groceries", ["bigbasket", "blinkit", "zepto", "instamart", "dmart", "supermarket", "kirana", "grocer"]],
  ["Transport", ["uber", "ola", "rapido", "metro", "bus", "irctc", "railway", "petrol", "fuel", "parking", "auto"]],
  ["Bills", ["electricity", "bescom", "water bill", "broadband", "airtel", "jio", "vi ", "recharge", "gas", "rent", "maintenance"]],
  ["Shopping", ["amazon", "flipkart", "myntra", "ajio", "meesho", "decathlon", "store"]],
  ["Education", ["udemy", "coursera", "book", "tuition", "college", "exam", "stationery"]],
  ["Health", ["pharmacy", "medical", "hospital", "clinic", "apollo", "practo", "gym", "fitness"]],
  ["Entertainment", ["netflix", "spotify", "bookmyshow", "pvr", "game", "prime video"]],
  ["Income", ["salary", "stipend", "refund", "cashback", "interest credited", "credit interest"]],
];

export function categorise(description) {
  const text = String(description || "").toLowerCase();
  for (const [category, words] of RULES) {
    for (const word of words) if (text.includes(word)) return category;
  }
  return "Uncategorised";
}

export function isIncome(category) { return category === "Income"; }

/* Split one CSV line, honouring double quotes and doubled quotes inside them. */
export function splitCsvLine(line) {
  const out = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/* Read an amount from a cell: strips currency marks, commas and spaces, and
   treats a trailing DR/CR or a leading minus as the sign. Returns null when the
   cell is not a number, so the caller can skip the row instead of guessing. */
export function parseAmount(cell, { debit = false } = {}) {
  if (cell === null || cell === undefined) return null;
  let text = String(cell).trim();
  if (!text) return null;
  let sign = 1;
  if (/^\(.*\)$/.test(text)) { sign = -1; text = text.slice(1, -1); }
  const suffix = text.match(/\s*(dr|cr)\.?$/i);
  if (suffix) {
    if (suffix[1].toLowerCase() === "dr") sign = -1;
    text = text.slice(0, suffix.index);
  }
  text = text.replace(/[₹$,\s]/g, "");
  if (text.startsWith("-")) { sign = -1; text = text.slice(1); }
  if (!/^\d*\.?\d+$/.test(text)) return null;
  const value = Number(text) * sign;
  if (!Number.isFinite(value)) return null;
  if (debit && value > 0) return -value;
  return value;
}

/* Normalise a date cell to YYYY-MM-DD. Accepts YYYY-MM-DD, DD/MM/YYYY and
   DD-MM-YYYY, which covers Indian bank exports. Anything else returns null. */
export function parseDate(cell) {
  const text = String(cell || "").trim();
  let m = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) {
    const d = m[1].padStart(2, "0"), mo = m[2].padStart(2, "0");
    if (Number(mo) > 12) return null;
    return `${m[3]}-${mo}-${d}`;
  }
  return null;
}

/* Parse a whole CSV. Finds the columns by header name, so column order does not
   matter, and falls back to date/description/amount when there is no header.
   Returns {rows, skipped, headers}. */
export function parseCsv(text) {
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { rows: [], skipped: 0, headers: [] };
  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const find = (...names) => header.findIndex((h) => names.some((n) => h === n || h.includes(n)));
  const hasHeader = find("date") >= 0 && (find("amount", "debit", "credit", "withdrawal", "deposit") >= 0);
  const cols = hasHeader
    ? { date: find("date"), desc: find("description", "narration", "particulars", "details", "merchant"),
        amount: find("amount"), debit: find("debit", "withdrawal", "paid out"), credit: find("credit", "deposit", "paid in") }
    : { date: 0, desc: 1, amount: 2, debit: -1, credit: -1 };
  const body = hasHeader ? lines.slice(1) : lines;
  const rows = [];
  let skipped = 0;
  body.forEach((line, i) => {
    const cells = splitCsvLine(line);
    const date = parseDate(cells[cols.date]);
    let amount = null;
    if (cols.debit >= 0 && cells[cols.debit]) amount = parseAmount(cells[cols.debit], { debit: true });
    if (amount === null && cols.credit >= 0 && cells[cols.credit]) amount = parseAmount(cells[cols.credit]);
    if (amount === null && cols.amount >= 0) amount = parseAmount(cells[cols.amount]);
    const desc = cols.desc >= 0 ? (cells[cols.desc] || "") : "";
    if (!date || amount === null || amount === 0) { skipped++; return; }
    rows.push({ id: `csv-${i}-${date}-${Math.abs(Math.round(amount * 100))}`,
                date, description: desc, amount, category: categorise(desc) });
  });
  return { rows, skipped, headers: hasHeader ? header : [] };
}

export function monthKey(date) { return String(date).slice(0, 7); }

export function monthLabel(key) {
  const [y, m] = String(key).split("-");
  return `${MONTHS[Number(m) - 1] || m} ${y}`;
}

/* Totals for one month: spend, income, net, and spend per category, with each
   category's share of the month's spending. */
export function summarise(rows, month) {
  const inMonth = rows.filter((r) => monthKey(r.date) === month);
  const byCategory = {};
  let spend = 0, income = 0;
  for (const r of inMonth) {
    // A row is income only when its category says so. Indian bank exports often
    // put spends in a single positive amount column, so the sign alone cannot
    // be trusted; the categoriser is what separates money in from money out.
    if (isIncome(r.category)) { income += Math.abs(r.amount); continue; }
    const amount = Math.abs(r.amount);
    spend += amount;
    byCategory[r.category] = (byCategory[r.category] || 0) + amount;
  }
  const categories = Object.entries(byCategory)
    .map(([name, amount]) => ({ name, amount: round2(amount), share: spend ? round2((amount / spend) * 100) : 0 }))
    .sort((a, b) => b.amount - a.amount);
  return { month, count: inMonth.length, spend: round2(spend), income: round2(income),
           net: round2(income - spend), categories };
}

export function months(rows) {
  return [...new Set(rows.map((r) => monthKey(r.date)))].sort().reverse();
}

/* Budget status: how much of each category's budget is used this month. */
export function budgetStatus(rows, budgets, month) {
  const s = summarise(rows, month);
  const spent = Object.fromEntries(s.categories.map((c) => [c.name, c.amount]));
  return Object.entries(budgets || {}).map(([name, limit]) => {
    const used = spent[name] || 0;
    return { name, limit: round2(limit), used: round2(used),
             left: round2(limit - used),
             pct: limit ? round2((used / limit) * 100) : null,
             over: used > limit };
  }).sort((a, b) => (b.pct || 0) - (a.pct || 0));
}

export function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
