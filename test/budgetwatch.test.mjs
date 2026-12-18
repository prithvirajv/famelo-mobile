import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fixedBillLines, planFillRows, applyFillRows, budgetWatchRows } from "../src/budgetWatchLogic.ts";

const line = (id, planned, extra = {}) => ({ id, name: id.toUpperCase(), planned, ...extra });
const categories = (...lines) => [{ name: "Home", color: "#000", lines }];
const spentFrom = (table) => (lineId, month) => table[`${lineId}:${month}`] || 0;

test("a steady bill left at $0 is found from its last three months of payments", () => {
  const spent = spentFrom({ "mortgage:2026-11": 2000, "mortgage:2026-10": 2010, "mortgage:2026-09": 1995, "gym:2026-11": 40, "gym:2026-10": 90, "gym:2026-09": 40 });
  const rows = fixedBillLines(categories(line("mortgage", 0), line("gym", 0), line("rent", 500)), spent, "2026-12");
  assert.deepEqual(rows.map((row) => [row.id, row.planned]), [["mortgage", 2000]]);
});

test("lines to plan again: only in the real current month, earlier plans first, steady bills marked, dismissed ones dropped", () => {
  const state = { budget: { month: "2026-12", categories: categories(line("mortgage", 0), line("power", 0)), dismissedReminders: { "2026-12": ["fill:power"] } } };
  const spent = spentFrom({ "mortgage:2026-11": 2000, "mortgage:2026-10": 2000, "mortgage:2026-09": 2000 });
  const earlier = [{ id: "power", name: "POWER", category: "Home", planned: 90, month: "2026-11" }];
  assert.deepEqual(planFillRows(state, "2026-12", earlier, spent).map((row) => [row.id, Boolean(row.paidEvery)]), [["mortgage", true]]);
  assert.deepEqual(planFillRows(state, "2027-01", earlier, spent), []);
});

test("applying the rows plans exactly those lines and nothing else", () => {
  const state = { budget: { month: "2026-12", income: 0, categories: categories(line("a", 0), line("b", 0), line("c", 7)) } };
  const next = applyFillRows(state, [{ id: "a", name: "A", category: "Home", planned: 120, month: "2026-11" }]);
  assert.deepEqual(next.budget.categories[0].lines.map((item) => item.planned), [120, 0, 7]);
  assert.equal(applyFillRows(state, []), state);
});

test("budget watch: over plan first, everyday lines running ahead early in the month, bills only once over", () => {
  const cats = categories(line("food", 100), line("fun", 100), line("rent", 100, { dueDay: 1 }), line("calm", 100));
  const spent = spentFrom({ "food:2026-12": 130, "fun:2026-12": 85, "rent:2026-12": 100, "calm:2026-12": 20 });
  const early = budgetWatchRows(cats, spent, "2026-12", "2026-12-10");
  assert.deepEqual(early.map((row) => [row.id, row.kind]), [["food", "over"], ["fun", "pace"]]);
  assert.equal(early[0].over, 30);
  const late = budgetWatchRows(cats, spent, "2026-12", "2026-12-28");
  assert.deepEqual(late.map((row) => row.id), ["food"], "pace only counts before two thirds of the month");
  assert.deepEqual(budgetWatchRows(cats, spent, "2026-12", "2027-01-05"), [], "not the current month");
  assert.deepEqual(budgetWatchRows(categories(line("x", 100)), spentFrom({ "x:2026-12": 102 }), "2026-12", "2026-12-10").map((row) => row.kind), ["pace"], "a few dollars over is not over");
});

test("Home shows both cards with Undo for planning, and the logic file imports no values", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /still at \{money\(0, currency\)\} this month/);
  assert.match(app, /line\{watchOver === 1 \? "" : "s"\}|are\)? over plan|over plan/);
  assert.match(app, /Plan all \{fillRows\.length\} the same as before/);
  assert.match(app, /dismissBudgetReminder\(state, `fill:\$\{row\.id\}`\)/);
  assert.match(app, /dismissBudgetReminder\(state, `watch:\$\{row\.id\}`\)/);
  assert.match(app, /offerUndo\(`Planned \$\{rows\.length\}/);
  assert.doesNotMatch(fs.readFileSync(new URL("../src/budgetWatchLogic.ts", import.meta.url), "utf8"), /^import (?!type)/m);
});
