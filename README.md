# Paisa

Where the month's money went. Import a bank statement CSV and get the month in
one screen: spend by category, budgets against what was actually spent, and the
biggest single spends.

Live: https://sandeep-136.github.io/paisa/

## What it is

A money tracker that keeps everything in the browser. There is no server, no
account and no upload: the CSV you pick is read in the page, the rows go into
IndexedDB on your device, and nothing leaves it.

The app is built as a client over an API surface. `src/api.js` is a small router
(`GET /api/transactions`, `POST /api/import`, `PATCH /api/transactions`,
`GET /api/summary`, `PUT /api/budgets`, `GET /api/export`, `POST /api/reset`)
and the screens only talk to those routes, so the UI does not know whether the
store behind them is IndexedDB or the in-memory Map the tests use. What a real
server would add is multi-device sync and a shared history; that is not built,
and the Import screen says so.

If the browser refuses local storage (private windows, some locked-down
settings), the app says so and keeps working for that session without saving.

## How to run it

Open https://sandeep-136.github.io/paisa/, or serve the folder and open it in a browser. The page uses ES modules, so opening the file directly from disk will not work:

```bash
python3 -m http.server 8000   # http://localhost:8000
```

The tests run with Node's built-in runner (see Tests below).

## Screens

- **Summary**: the month's spend, income, net and count; a bar per category with
  its share; budgets with what is left and what is over; the five biggest spends.
- **Transactions**: every row, filterable by month, category and text, with the
  category editable inline. Changing one re-computes the summary.
- **Budgets**: a monthly limit per category.
- **Import**: bank CSV by file or pasted rows, the sample month, JSON export and
  a delete-everything button.

## CSV handling

Columns are found by name, so order does not matter: a date column, a
description or narration column, and either an amount column or separate debit
and credit columns. Dates may be `2026-11-01`, `01/11/2026` or `01-11-2026`.
Amounts may carry `₹`, commas, `DR`/`CR` suffixes or brackets. Rows without a
readable date or amount are counted and skipped rather than guessed at, and
re-importing the same file adds nothing, because rows are de-duplicated by date,
description and amount.

Income is decided by the category rule, not by the sign, because Indian bank
exports often put every row in one positive amount column.

## Tests

```bash
node --test tests/core.test.js tests/api.test.js
```

21 tests: parsing (quoted commas, currency marks, three date formats, debit and
credit columns, rows without a header), categorising, monthly aggregation and
shares, budget maths including overspend, and every API route including
idempotent import, filters, edits, export and reset.

## Limits

- One browser profile only. There is no account, no server and no sync: moving to another device means exporting the file and importing it there.
- If the browser refuses local storage, the app says so and works for that session without saving.
- Import expects the columns described above. A file without a date column and an amount, debit or credit column is counted and skipped, not guessed at.
- Budgets and categories are whatever you set; nothing is inferred from the description beyond the category rules you write.

## Layout

```
src/core.js    parsing, categorising, aggregation, budgets (pure functions)
src/repo.js    the store interface: IndexedDB in the browser, a Map in tests
src/api.js     the routes the UI calls
assets/app.js  the screens
tests/         node:test, no browser needed
```

## Sample data

The Import screen can fill the app with a fictional month of student spending.
It is invented for the demo, not anyone's statement.

A project by Sandeep Sagar.
