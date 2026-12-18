import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { oddCharges, billSuggestions } from "../src/outlookLogic.ts";
import { taxTagSummary, taxSheetRows, taxTagOf, csvText, TAX_HEADER } from "../src/taxSheetLogic.ts";
import { markNotABill, addSuggestedBill } from "../src/budgetLogic.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const webLib = path.resolve(here, "../../here-s-a-prompt-you-can/lib");
const present = fs.existsSync(path.join(webLib, "tax-sheet.js"));
const require = createRequire(import.meta.url);
const web = (name) => require(path.join(webLib, name));
const skip = present ? false : "the web repo is not next to this one";

const row = (id, date, amount, payee = "Streamly", lineId = "fun") => ({ id: String(id), date, amount, payee, lineId, accountId: "a" });
const monthly = (payee, lineId, amount, day = "12") => ["2026-09", "2026-10", "2026-11"].map((month, index) => row(`${payee}${index}`, `${month}-${day}`, amount, payee, lineId));
const lines = [
  { id: "fun", name: "Fun", planned: 0 }, { id: "power", name: "Utilities", planned: 120 }, { id: "paid", name: "Rent", planned: 1800, dueDay: 1 },
  { id: "rb", name: "Phone", planned: 60, recurringBill: { enabled: true } }, { id: "no", name: "Gym", planned: 40, notABill: true }
];

test("price rise: a fixed price that held for two charges, then went up, on a monthly or yearly rhythm", () => {
  const rise = [row(1, "2026-10-12", 9.99), row(2, "2026-11-12", 9.99), row(3, "2026-12-12", 12.99)];
  const [found] = oddCharges(rise, "2026-12-13", [], 2);
  assert.deepEqual([found.kind, found.usual, found.amount, found.id], ["rise", 9.99, 12.99, "streamly:2026-12-12"]);
  assert.deepEqual(oddCharges([row(1, "2026-10-12", 9.99), row(2, "2026-11-12", 9.99), row(3, "2026-12-12", 9.99)], "2026-12-13", [], 2).map((item) => item.kind), ["new"]);
  assert.deepEqual(oddCharges([row(1, "2026-11-01", 9.99), row(2, "2026-11-08", 9.99), row(3, "2026-11-15", 12.99)], "2026-11-16", [], 2), []);
  assert.deepEqual(oddCharges(rise, "2027-01-20", [], 14), []);
  const yearly = [row(1, "2024-03-10", 100, "Car Insurance"), row(2, "2025-03-10", 100, "Car Insurance"), row(3, "2026-03-10", 120, "Car Insurance")];
  assert.equal(oddCharges(yearly, "2026-03-11", [], 2)[0].kind, "rise");
});

test("bill suggestions: monthly repeating charges whose budget line has no due day", () => {
  const transactions = [...monthly("Streamly", "fun", 9.99), ...monthly("Power Co", "power", 100, "03"), ...monthly("Water Dept", "power", 60, "20"), ...monthly("Landlord", "paid", 1800, "01"), ...monthly("Mobile", "rb", 60), ...monthly("Gym Club", "no", 40), ...monthly("Nowhere", "missing-line", 30)];
  const found = billSuggestions(transactions, lines, "2026-12-01");
  assert.deepEqual(found.map((item) => [item.payee, item.lineName, item.dueDay, item.amount]), [["Power Co", "Utilities", 3, 100], ["Streamly", "Fun", 12, 9.99]]);
  assert.deepEqual(billSuggestions(transactions, lines, "2026-12-01", [found[0].key]).map((item) => item.payee), ["Water Dept", "Streamly"]);
  assert.deepEqual(billSuggestions(transactions, lines, "2026-12-01", [], [found[1].key]).map((item) => item.payee), ["Power Co"]);
  assert.equal(billSuggestions(monthly("Late Fee Co", "fun", 25, "31"), lines, "2026-12-01")[0].dueDay, 28);
});

const state = (extra = {}) => ({ budget: { categories: [{ id: "c", name: "All", lines: lines.map((line) => ({ ...line })) }] }, ...extra });
const lineOf = (s, id) => s.budget.categories[0].lines.find((line) => line.id === id);

test("Add as a bill sets the due day, fills a missing plan and clears 'not a bill'; Not a bill is remembered", () => {
  const added = addSuggestedBill(state(), "fun", 12, 9.99);
  assert.deepEqual([lineOf(added, "fun").dueDay, lineOf(added, "fun").planned], [12, 10]);
  assert.equal(lineOf(addSuggestedBill(state(), "power", 3, 100), "power").planned, 120, "an existing plan is kept");
  assert.equal("notABill" in lineOf(addSuggestedBill(state(), "no", 9, 40), "no"), false);
  const marked = markNotABill(state(), "paid");
  assert.deepEqual([lineOf(marked, "paid").dueDay, lineOf(marked, "paid").notABill], [null, true]);
});

const tx = [
  { id: "1", date: "2026-03-10", payee: "Red Cross", amount: 100, tags: ["Charity"], lineId: "gifts" },
  { id: "2", date: "2026-01-05", payee: "Food, Bank \"Co\"", amount: 50, tags: ["charity", "#Charity"], lineId: "gifts", memo: "winter drive" },
  { id: "3", date: "2026-06-20", payee: "Clinic", amount: 240.5, tags: ["medical", "charity"], lineId: "health" },
  { id: "4", date: "2026-07-01", payee: "Clinic", amount: -40.5, tags: ["medical"], lineId: "health" },
  { id: "5", date: "2025-12-31", payee: "Last year", amount: 999, tags: ["charity"] },
  { id: "6", date: "2026-08-01", payee: "Untagged", amount: 10, tags: [] },
  { id: "7", date: "2026-09-01", payee: "No tags field", amount: 10 }
];

test("tax sheet: tag totals, rows, one-tag filter and CSV quoting", () => {
  assert.equal(taxTagOf(" #Charity "), "charity");
  assert.deepEqual(taxTagSummary(tx, 2026), [{ tag: "charity", count: 3, total: 390.5 }, { tag: "medical", count: 2, total: 200 }]);
  assert.deepEqual(taxTagSummary(tx, 2030), []);
  const names = { gifts: "Gifts", health: "Health" };
  const rows = taxSheetRows(tx, 2026, { lineName: (id) => names[id] });
  assert.deepEqual(rows[0], TAX_HEADER);
  assert.deepEqual(rows[rows.length - 1], ["medical total", "", "2 transactions", "", "200.00", ""]);
  assert.equal(taxSheetRows(tx, 2026, { tags: ["Medical"] }).length, 4);
  assert.match(csvText(rows), /"Food, Bank ""Co"""/);
  assert.ok(csvText(rows).endsWith("\r\n"));
});

test("price rise, bill suggestions and the tax sheet agree with the web", { skip }, () => {
  const webCharges = web("recurring-charges.js");
  const webTax = web("tax-sheet.js");
  const cases = [
    [row(1, "2026-10-12", 9.99), row(2, "2026-11-12", 9.99), row(3, "2026-12-12", 12.99)],
    [row(1, "2026-10-12", 10), row(2, "2026-11-12", 10), row(3, "2026-12-12", 40)],
    [row(1, "2026-10-12", 80), row(2, "2026-11-12", 95), row(3, "2026-12-12", 130)],
    [row(1, "2024-03-10", 100, "Insurance"), row(2, "2025-03-10", 100, "Insurance"), row(3, "2026-03-10", 120, "Insurance")]
  ];
  const norm = (list) => list.map((item) => [item.id, item.kind, item.payee, Math.round(item.amount * 100), item.date, Math.round(item.usual * 100)]);
  cases.forEach((rows, index) => [2, 14, 400].forEach((days) => assert.deepEqual(norm(oddCharges(rows, "2026-12-13", [], days)), norm(webCharges.oddCharges(rows, "2026-12-13", [], days)), `case ${index}, ${days} days`)));
  const transactions = [...monthly("Streamly", "fun", 9.99), ...monthly("Power Co", "power", 100, "03"), ...monthly("Water Dept", "power", 60, "20"), ...monthly("Landlord", "paid", 1800, "01"), ...monthly("Gym Club", "no", 40)];
  assert.deepEqual(billSuggestions(transactions, lines, "2026-12-01", ["x"], ["y"]), webCharges.billSuggestions(transactions, lines, "2026-12-01", ["x"], ["y"]));
  assert.deepEqual(taxTagSummary(tx, 2026), webTax.taxTagSummary(tx, 2026));
  const names = { gifts: "Gifts", health: "Health" };
  assert.deepEqual(taxSheetRows(tx, 2026, { tags: ["charity"], lineName: (id) => names[id] }), webTax.taxSheetRows(tx, 2026, { tags: ["charity"], lineName: (id) => names[id] }));
});
