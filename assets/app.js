import { createApi } from "../src/api.js";
import { idbStore, memoryStore } from "../src/repo.js";
import { monthLabel, round2 } from "../src/core.js";

/* IndexedDB is the real store. Some browsers (and private modes) refuse it, so
   the app falls back to memory for the session and says so instead of hanging. */
async function pickStore() {
  try {
    const store = idbStore();
    await Promise.race([store.all("transactions"), new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 1500))]);
    return { store, persistent: true };
  } catch (e) {
    return { store: memoryStore(), persistent: false };
  }
}
const picked = await pickStore();
const call = createApi(picked.store);
if (!picked.persistent) {
  const note = document.createElement("p");
  note.className = "muted";
  note.style.cssText = "background:#fdf3ef;border:1px solid #e3c9c2;color:#a8412a;padding:8px 10px;border-radius:8px;margin:0 0 12px";
  note.textContent = "This browser would not open local storage, so nothing will be saved after you close the tab. Everything else works.";
  document.getElementById("main").prepend(note);
}
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => (n < 0 ? "-" : "") + "₹" + Math.abs(Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 });

const SAMPLE = [
  ["2026-11-02", "Swiggy order Koramangala", -486],
  ["2026-11-03", "Metro card recharge", -300],
  ["2026-11-04", "BigBasket weekly groceries", -2140.5],
  ["2026-11-05", "Airtel broadband", -999],
  ["2026-11-06", "Stipend credit", 15000],
  ["2026-11-07", "Uber to campus", -215],
  ["2026-11-09", "Zomato dinner", -320],
  ["2026-11-10", "BESCOM electricity", -1240],
  ["2026-11-11", "Blinkit late night", -268],
  ["2026-11-12", "Udemy course", -449],
  ["2026-11-13", "Apollo pharmacy", -186],
  ["2026-11-14", "PVR tickets", -700],
  ["2026-11-16", "Rapido rides", -140],
  ["2026-11-18", "Amazon headphones", -2999],
  ["2026-11-20", "Room rent share", -7500],
  ["2026-11-21", "Swiggy lunch", -245],
  ["2026-11-23", "Gym membership", -1500],
  ["2026-11-25", "IRCTC train ticket", -640],
  ["2026-11-27", "Zepto groceries", -512],
  ["2026-11-28", "Cafe coffee with friends", -380],
  ["2026-11-30", "Spotify", -119],
];

const state = { month: null, months: [], categories: [] };

async function refresh() {
  const summary = await call("GET", "/api/summary", null, state.month ? { month: state.month } : {});
  state.month = summary.month;
  state.months = summary.months;
  state.categories = summary.categories.map((c) => c.name);
  renderSummary(summary);
  renderMonthSelects();
  await renderTransactions();
  await renderBudgets();
}

function renderSummary(s) {
  $("summary-title").textContent = monthLabel(s.month);
  const biggest = s.categories[0];
  $("stats").innerHTML = [
    [money(s.spend), "spent"],
    [money(s.income), "came in"],
    [money(s.net), "net"],
    [String(s.count), "transactions"],
  ].map(([v, l]) => `<div class="s"><div class="n">${esc(v)}</div><div class="l">${l}</div></div>`).join("");

  const max = Math.max(1, ...s.categories.map((c) => c.amount));
  $("bars").innerHTML = s.categories.length
    ? s.categories.map((c) => `
      <div class="brow">
        <span class="bl">${esc(c.name)}</span>
        <span class="btrack"><i style="width:${Math.max(2, (c.amount / max) * 100)}%"></i></span>
        <span class="bv">${money(c.amount)}<em>${Math.round(c.share)}%</em></span>
      </div>`).join("")
    : '<p class="muted">Nothing recorded for this month yet. Import a statement on the Import screen.</p>';
  $("budgethint").textContent = biggest ? `Largest category: ${biggest.name} at ${Math.round(biggest.share)}% of the month's spending.` : "";

  $("budgetlist").innerHTML = s.budgets.length
    ? s.budgets.map((b) => `
      <div class="budget ${b.over ? "over" : ""}">
        <div class="bh"><b>${esc(b.name)}</b><span>${money(b.used)} of ${money(b.limit)}</span></div>
        <div class="btrack"><i style="width:${Math.min(100, b.pct || 0)}%"></i></div>
        <div class="bm">${b.over ? "over by " + money(-b.left) : money(b.left) + " left"}${b.pct === null ? "" : " · " + Math.round(b.pct) + "% used"}</div>
      </div>`).join("")
    : '<p class="muted">No budgets set. Add them on the Budgets screen and this fills in.</p>';
}

async function renderTransactions() {
  const q = $("q").value.trim();
  const month = $("fmonth").value;
  const cat = $("fcat").value;
  const query = {};
  if (month) query.month = month;
  if (cat) query.category = cat;
  if (q) query.q = q;
  const { transactions } = await call("GET", "/api/transactions", null, query);
  const cats = ["Uncategorised", "Food", "Groceries", "Transport", "Bills", "Shopping", "Education", "Health", "Entertainment", "Income"];
  $("txlist").innerHTML = transactions.length
    ? `<table class="tx"><tbody>${transactions.map((t) => `
      <tr>
        <td class="d">${esc(t.date.slice(8))} ${esc(monthLabel(t.date.slice(0, 7)).split(" ")[0])}</td>
        <td class="desc">${esc(t.description)}</td>
        <td class="cat"><select data-id="${esc(t.id)}" aria-label="Category">${cats.map((c) => `<option ${c === t.category ? "selected" : ""}>${c}</option>`).join("")}</select></td>
        <td class="amt ${t.category === "Income" ? "in" : ""}">${money(t.category === "Income" ? Math.abs(t.amount) : -Math.abs(t.amount))}</td>
      </tr>`).join("")}</tbody></table>`
    : '<p class="muted">No transactions match. Clear the filters, or import a statement.</p>';
  $("txlist").querySelectorAll("select[data-id]").forEach((sel) => {
    sel.addEventListener("change", async () => {
      await call("PATCH", "/api/transactions", { id: sel.dataset.id, category: sel.value });
      await refresh();
    });
  });
  $("fcat").innerHTML = ['<option value="">All categories</option>']
    .concat(cats.map((c) => `<option ${c === cat ? "selected" : ""}>${c}</option>`)).join("");
}

async function renderBudgets() {
  const { budgets } = await call("GET", "/api/budgets");
  const cats = ["Food", "Groceries", "Transport", "Bills", "Shopping", "Education", "Health", "Entertainment"];
  $("budgetform").innerHTML = cats.map((c) => `
    <label class="brow-form"><span>${c}</span>
      <input type="number" min="0" step="50" data-cat="${c}" value="${budgets[c] ?? ""}" placeholder="no limit">
    </label>`).join("");
}

function renderMonthSelects() {
  const opts = state.months.map((m) => `<option value="${m}" ${m === state.month ? "selected" : ""}>${monthLabel(m)}</option>`).join("");
  $("month").innerHTML = opts;
  const keep = $("fmonth").value;
  $("fmonth").innerHTML = '<option value="">All months</option>' + state.months.map((m) => `<option value="${m}" ${m === keep ? "selected" : ""}>${monthLabel(m)}</option>`).join("");
}

async function renderBiggest() {
  const { transactions } = await call("GET", "/api/transactions", null, state.month ? { month: state.month } : {});
  const top = transactions.filter((t) => t.category !== "Income").sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 5);
  $("biggest").innerHTML = top.length
    ? top.map((t) => `<li><span>${esc(t.description)}</span><span class="muted">${esc(t.category)}</span><b>${money(-Math.abs(t.amount))}</b></li>`).join("")
    : '<li class="muted">Nothing yet.</li>';
}

function show(screen) {
  document.querySelectorAll(".screen").forEach((s) => { s.hidden = s.id !== `screen-${screen}`; });
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.screen === screen));
  if (screen === "summary") renderBiggest();
}

function route() {
  const name = (location.hash.replace("#/", "") || "summary").split("?")[0];
  show(["summary", "transactions", "budgets", "settings"].includes(name) ? name : "summary");
}

$("month").addEventListener("change", (e) => { state.month = e.target.value; refresh(); });
$("fmonth").addEventListener("change", renderTransactions);
$("fcat").addEventListener("change", renderTransactions);
$("q").addEventListener("input", renderTransactions);
$("savebudgets").addEventListener("click", async () => {
  const budgets = {};
  document.querySelectorAll("#budgetform input[data-cat]").forEach((i) => { if (i.value !== "") budgets[i.dataset.cat] = Number(i.value); });
  await call("PUT", "/api/budgets", { budgets });
  await refresh();
  $("savebudgets").textContent = "Saved";
  setTimeout(() => { $("savebudgets").textContent = "Save budgets"; }, 1500);
});
$("csvfile").addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const csv = await file.text();
  const res = await call("POST", "/api/import", { csv });
  $("importresult").innerHTML = `<p class="ok">Read ${res.imported} rows${res.skipped ? `, skipped ${res.skipped} rows it could not read` : ""}${res.duplicates ? `, ignored ${res.duplicates} already there` : ""}.</p>`;
  await refresh();
});
$("importtext").addEventListener("click", async () => {
  const csv = $("csvtext").value;
  if (!csv.trim()) return;
  const res = await call("POST", "/api/import", { csv });
  $("importresult").innerHTML = `<p class="ok">Read ${res.imported} rows${res.skipped ? `, skipped ${res.skipped}` : ""}${res.duplicates ? `, ignored ${res.duplicates} duplicates` : ""}.</p>`;
  $("csvtext").value = "";
  await refresh();
});
$("sample").addEventListener("click", async () => {
  const csv = "Date,Description,Amount\n" + SAMPLE.map((r) => `${r[0]},${r[1]},${r[2]}`).join("\n");
  const res = await call("POST", "/api/import", { csv });
  $("importresult").innerHTML = `<p class="ok">Loaded ${res.imported} sample rows.</p>`;
  await refresh();
});
$("exportbtn").addEventListener("click", async () => {
  const dump = await call("GET", "/api/export");
  const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `paisa-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$("resetbtn").addEventListener("click", async () => {
  if (!confirm("Delete every transaction and budget in this browser?")) return;
  await call("POST", "/api/reset");
  state.month = null;
  await refresh();
});
window.addEventListener("hashchange", route);

/* A ?seed=sample link fills an empty app with the sample month, so a first
   visit can show the screens without anyone importing a file first. */
async function maybeSeed() {
  if (new URLSearchParams(location.search).get("seed") !== "sample") return;
  const existing = await call("GET", "/api/transactions");
  if (existing.transactions.length) return;
  const csv = "Date,Description,Amount\n" + SAMPLE.map((r) => `${r[0]},${r[1]},${r[2]}`).join("\n");
  await call("POST", "/api/import", { csv });
}

maybeSeed().then(refresh).then(route).catch((err) => {
  document.getElementById("main").innerHTML = `<div class="panel"><h2>Could not start</h2><p class="muted">${esc(err.message)}</p></div>`;
});
