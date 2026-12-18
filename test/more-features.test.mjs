import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { oddCharges } from "../src/outlookLogic.ts";
import { payslipSavingPerMonth } from "../src/forecastLogic.ts";
import { yearReview, yearReviewDefaultYear } from "../src/yearReviewLogic.ts";
import { allowanceInUse, allowanceOwed, markAllowancePaid } from "../src/allowanceLogic.ts";
import { markNotABill } from "../src/budgetLogic.ts";

const row = (date, payee, amount) => ({ date, payee, amount, lineId: "l1" });

test("odd charges match the web: a far-above-usual charge is flagged once, a wide-ranging payee is not, 'That's fine' hides it", () => {
  const history = [row("2026-08-10", "Corner Garage", 40), row("2026-09-10", "Corner Garage", 42), row("2026-10-10", "Corner Garage", 41), row("2026-11-10", "Corner Garage", 43)];
  const big = [...history, row("2026-12-15", "Corner Garage", 400)];
  const found = oddCharges(big, "2026-12-17");
  assert.deepEqual(found.map((item) => [item.kind, item.payee, item.amount]), [["big", "Corner Garage", 400]]);
  assert.deepEqual(oddCharges(big, "2026-12-17", [found[0].id]), []);
  assert.deepEqual(oddCharges(big, "2027-02-20"), []);
  const wide = ["20", "300", "35", "280", "30"].map((amount, index) => row(`2026-0${index + 6}-05`, "Grocer", Number(amount)));
  assert.deepEqual(oddCharges([...wide, row("2026-12-15", "Grocer", 310)], "2026-12-17"), []);
  const subscription = [row("2026-10-12", "StreamBox Plus", 12.99), row("2026-11-12", "StreamBox Plus", 12.99), row("2026-12-12", "StreamBox Plus", 12.99)];
  assert.deepEqual(oddCharges(subscription, "2026-12-17").map((item) => [item.kind, item.payee]), [["new", "StreamBox Plus"]]);
  assert.deepEqual(oddCharges([...subscription, row("2027-01-12", "StreamBox Plus", 12.99)], "2027-01-14"), []);
  assert.deepEqual(oddCharges([row("2026-12-01", "Card payment thank you", 900)], "2026-12-17"), []);
});

test("payslip contributions add up per month and match the web figure", () => {
  const paychecks = [
    { recurrence: "biweekly", contributions: [{ amount: 400 }, { amount: 100 }] }, { recurrence: "monthly", contributions: [{ amount: 50 }] },
    { recurrence: "weekly", endDate: "2026-06-01", contributions: [{ amount: 999 }] }, { recurrence: "bonus", contributions: [{ amount: 5000 }] }, { recurrence: "once" }
  ];
  assert.equal(payslipSavingPerMonth(paychecks, "2026-12-17"), Math.round(((500 * 26 + 50 * 12) / 12) * 100) / 100);
  assert.equal(payslipSavingPerMonth([], "2026-12-17"), 0);
});

test("year in review matches the web: totals, rate, changes, top categories, costliest and lightest month", () => {
  assert.equal(yearReviewDefaultYear("2026-12-01"), 2026);
  assert.equal(yearReviewDefaultYear("2027-02-10"), 2026);
  const review = yearReview({
    year: 2026, months: [{ month: "2026-01", income: 5000, expenses: 3000 }, { month: "2026-02", income: 5000, expenses: 4000 }, { month: "2026-03", income: 0, expenses: 0 }],
    priorMonths: [{ month: "2025-01", income: 8000, expenses: 5000 }],
    categories: [{ name: "Food", value: 3000 }, { name: "Fun", value: 500 }, { name: "Housing", value: 3500 }], priorCategories: [{ name: "Food", value: 2000 }, { name: "Fun", value: 900 }],
    netWorth: { start: 1000, end: 8000 }, repeating: [{ payee: "Gym", perYear: 600 }, { payee: "Phone", perYear: 900 }]
  });
  assert.deepEqual([review.income, review.spending, review.saved, review.savingsRate, review.incomeChange, review.spendingChange], [10000, 7000, 3000, 30, 25, 40]);
  assert.deepEqual(review.top.map((item) => [item.name, item.share]), [["Housing", 50], ["Food", 43], ["Fun", 7]]);
  assert.deepEqual([review.biggestRise.name, review.biggestDrop.name, review.priciestMonth.month, review.lightestMonth.month, review.netWorth.change], ["Food", "Fun", "2026-02", "2026-01", 7000]);
  assert.deepEqual(review.repeating, { yearly: 1500, top: [{ payee: "Phone", perYear: 900 }, { payee: "Gym", perYear: 600 }] });
  assert.equal(yearReview({ year: 2024, months: [{ month: "2024-01", income: 0, expenses: 0 }] }).empty, true);
});

test("allowance matches the web, and paying moves the paid-through day with an activity line", () => {
  const chores = [
    { id: "c1", title: "Dishes", reward: 2, assignees: [{ key: "kid", name: "Sam" }, { key: "kid2", name: "Alex" }], completedBy: { "2026-12-10": ["kid"], "2026-12-12": ["kid", "kid2"], "2026-12-20": ["kid"] } },
    { id: "c2", title: "Bins", reward: 1.5, assignees: [{ key: "kid", name: "Sam" }], completedBy: { "2026-12-11": ["kid", "gone"] } },
    { id: "c3", title: "Unpaid chore", assignees: [{ key: "kid", name: "Sam" }], completedBy: { "2026-12-11": ["kid"] } }
  ];
  assert.equal(allowanceInUse(chores), true);
  assert.equal(allowanceInUse([chores[2]]), false);
  const owed = allowanceOwed(chores, {}, "2026-12-17");
  assert.deepEqual(owed.map((person) => [person.name, person.earned, person.count]), [["Sam", 5.5, 3], ["Alex", 2, 1]]);
  assert.deepEqual(allowanceOwed(chores, { kid: "2026-12-11" }, "2026-12-31").map((person) => [person.name, person.earned]), [["Sam", 4], ["Alex", 2]]);
  const state = { calendar: { events: [], chores }, household: { activity: ["old"] } };
  const paid = markAllowancePaid(state, "kid", "Sam", "$5.50", "2026-12-17");
  assert.equal(paid.calendar.allowancePaid.kid, "2026-12-17");
  assert.equal(paid.household.activity[0], "Paid Sam $5.50 allowance");
  assert.deepEqual(allowanceOwed(paid.calendar.chores, paid.calendar.allowancePaid, "2026-12-17").map((person) => person.name), ["Alex"]);
});

test("'Not a bill' clears the due day and switches an automatic recurring bill off, leaving the line and everything else alone", () => {
  const state = { budget: { month: "2026-12", income: 0, categories: [{ name: "Home", color: "#000", lines: [
    { id: "a", name: "Rent", planned: 1000, dueDay: 1 },
    { id: "b", name: "Insurance", planned: 100, dueDay: 15, recurringBill: { enabled: true, amount: 1200, frequency: "yearly", dueDate: "2026-12-15" } },
    { id: "c", name: "Fun", planned: 50, dueDay: 3 }
  ] }] } };
  const next = markNotABill(state, "b");
  const [rent, insurance, fun] = next.budget.categories[0].lines;
  assert.equal(insurance.dueDay, null);
  assert.equal(insurance.recurringBill.enabled, false);
  assert.equal(insurance.recurringBill.amount, 1200);
  assert.equal(insurance.planned, 100);
  assert.deepEqual([rent.dueDay, fun.dueDay], [1, 3]);
  assert.equal(state.budget.categories[0].lines[1].dueDay, 15, "the old state is untouched");
});

test("the phone wires the new cards: odd charges, year in review, forecast fill, Not a bill, allowance and its chore field", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  for (const needle of ["oddCharges(state.transactions, today", "A charge worth a look", "Year in review (", "YEAR IN REVIEW", "paycheckSaving: plan.paycheckSaving || fromPayslips", "placeholder={String(fromPayslips || 0)}", "is not a bill", "markNotABill(state, lineId)", "allowanceOwed(state.calendar.chores", "markAllowancePaid(state,", "Allowance each time it is done (optional)", "reward: Math.max(0, Math.round((Number(choreReward) || 0) * 100) / 100)"]) {
    assert.ok(app.includes(needle), needle);
  }
  for (const file of ["yearReviewLogic.ts", "allowanceLogic.ts"]) {
    assert.doesNotMatch(fs.readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"), /^import (?!type)/m, `${file} imports no values`);
  }
});
