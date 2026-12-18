import assert from "node:assert/strict";
import test from "node:test";
import { cashAddDays, cashComing, cashOutlook, cashEverydaySpending, cardPayments, cardDueDates, repeatingCharges, expiringDocuments, emergencyFund, cashOutlookData } from "../src/outlookLogic.ts";
import { forecastSanitize, runForecast, forecastChance, forecastNewEvent, forecastStart } from "../src/forecastLogic.ts";

test("cash outlook matches web: paydays, unpaid bills and scheduled payments on their days", () => {
  const events = cashComing({
    today: "2026-12-17", days: 30, accountIds: ["chk"],
    paychecks: [{ name: "Pay", amount: 1000, date: "2026-12-04", recurrence: "biweekly", depositAccountId: "chk" }, { name: "Elsewhere", amount: 9, date: "2026-12-20", recurrence: "once", depositAccountId: "sav" }],
    bills: [{ id: "rent", name: "Rent", amount: 1500, dueDay: 1, paid: true }, { id: "power", name: "Power", amount: 100, dueDay: 10, paid: false, left: 70 }, { id: "phone", name: "Phone", amount: 50, dueDay: 31, paid: false }, { id: "ins", name: "Insurance", amount: 600, nextDue: "2027-01-05" }],
    scheduled: [{ payee: "Lawn", amount: 40, anchorDate: "2026-12-05", recurrence: "monthly" }, { payee: "Rent twin", amount: 1500, anchorDate: "2026-12-01", recurrence: "monthly", lineId: "rent" }]
  });
  assert.deepEqual(events.map((event) => `${event.date} ${event.label} ${event.amount}${event.late ? " late" : ""}`), [
    "2026-12-18 Pay 1000", "2026-12-18 Power -70 late", "2026-12-31 Phone -50", "2027-01-01 Pay 1000", "2027-01-01 Rent -1500", "2027-01-05 Lawn -40", "2027-01-05 Insurance -600", "2027-01-10 Power -100", "2027-01-15 Pay 1000"
  ]);
  const outlook = cashOutlook({ today: "2026-12-17", days: 30, startBalance: 200, events, floor: 100 });
  assert.deepEqual([outlook.lowest.date, outlook.below.date, cashAddDays("2026-12-31", 1)], ["2027-01-10", "2027-01-05", "2027-01-01"]);
  assert.equal(cashEverydaySpending([{ accountId: "chk", date: "2026-10-19", amount: 300 }, { accountId: "chk", date: "2026-12-01", amount: 300 }], ["chk"], [], "2026-12-17"), 10);
});

test("card payments match web", () => {
  const card = { dueDay: 5, owed: 1500, statement: { amount: 1200, dueDate: "2027-01-05" }, monthlySpend: 800, payments: [] };
  assert.deepEqual(cardPayments(card, "2026-12-17").payments, [{ date: "2027-01-05", amount: 1200 }]);
  assert.equal(cardPayments({ ...card, payments: [{ date: "2026-12-15", amount: 1000 }] }, "2026-12-17").next, 200);
  assert.deepEqual(cardPayments({ dueDay: 20, owed: 300, statement: null, monthlySpend: 800, payments: [{ date: "2026-12-10", amount: 1200 }] }, "2026-12-17").payments, [{ date: "2026-12-20", amount: 0 }, { date: "2027-01-20", amount: 800 }]);
  assert.deepEqual(cardDueDates(31, "2027-02-01", "2027-04-01"), ["2027-02-28", "2027-03-31"]);
});

test("the outlook gathers accounts, bills and card dates from the household", () => {
  const state = {
    accounts: [{ id: "chk", type: "checking", name: "Checking" }, { id: "visa", type: "credit_card", name: "Visa", dueDay: 21, statement: { amount: 900, dueDate: "2026-12-21" } }],
    transactions: [], transfers: [], paychecks: [], recurringExpenses: [],
    budget: { month: "2026-12", categories: [{ name: "Home", lines: [{ id: "rent", name: "Rent", planned: 1000, dueDay: 28 }, { id: "payoff", name: "Credit card payoff", planned: 500, dueDay: 28 }] }] }
  };
  const data = cashOutlookData(state, "2026-12-17", (id) => (id === "chk" ? 3000 : 2000));
  assert.deepEqual(data.events.map((event) => [event.label, event.amount]).slice(0, 2), [["Visa payment", -900], ["Rent", -1000]]);
  assert.ok(!data.events.some((event) => event.label === "Credit card payoff"), "not counted twice");
  assert.equal(data.cardsOwed, 0);
});

test("repeating charges, expiring documents and the emergency fund", () => {
  const charge = (payee, date, amount) => ({ payee, date, amount });
  const found = repeatingCharges([charge("NETFLIX.COM", "2026-08-03", 15.49), charge("NETFLIX.COM", "2026-09-03", 15.49), charge("NETFLIX.COM", "2026-10-03", 15.49), charge("NETFLIX.COM", "2026-11-03", 17.99), charge("NETFLIX.COM", "2026-12-03", 17.99)], "2026-12-17");
  assert.deepEqual([found.length, found[0].cadence, found[0].rise], [1, "monthly", { from: 15.49, to: 17.99, since: "2026-11-03" }]);
  assert.deepEqual(expiringDocuments([{ id: "a", name: "a", expiryDate: "2027-01-16" }, { id: "b", name: "b", expiryDate: "2027-03-01" }], "2026-12-17").map((item) => [item.id, item.days]), [["a", 30]]);
  assert.equal(emergencyFund(5200, [], 5200).covers, 1);
  assert.equal(emergencyFund(0, [100, 100], 0), null);
});

test("forecast matches web: paycheck savings, a second plan, chance of success", () => {
  const start = { invested: 100000, cash: 0, property: 0, other: 0, debts: [] };
  const settings = forecastSanitize({ returnRate: 0, inflation: 0, years: 5, paycheckSaving: 100, planB: { paycheckSaving: 200, events: [] } });
  assert.deepEqual(runForecast({ start, settings, monthlySaving: 0, thisYear: 2027 }).points.map((point) => point.invested).slice(0, 3), [100000, 101200, 102400]);
  assert.equal(settings.planB.paycheckSaving, 200);
  const steady = forecastSanitize({ returnRate: 5, inflation: 0, years: 30 });
  const retire = (spend) => forecastChance({ start, settings: steady, monthlySaving: 0, thisYear: 2027, events: [{ id: "r", kind: "retire", name: "R", year: 2027, spend, income: 0 }] }).percent;
  assert.ok(retire(300) > 70 && retire(900) < 40);
  assert.equal(forecastNewEvent("college", 2027, "x").year, 2037);
  assert.equal(forecastStart([{ assetClass: "stock" }], [], [], () => 5).invested, 5);
});

test("the phone screens are reachable and wired to the looking-ahead logic", async () => {
  const fs = await import("node:fs");
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /subScreen === "forecast" \? <ForecastScreen state=\{state\} onSave=\{save\}/);
  assert.match(app, /onOpenForecast=\{\(\) => setSubScreen\("forecast"\)\}/);
  assert.match(app, /<CashOutlookCard state=\{state\} onSave=\{onSave\} \/>/);
  assert.match(app, /cashWarning\(state, today, balanceOf\)/);
  assert.match(app, /expiringDocuments\(homeDocuments, today\)/);
  // the expiry switch is one row of Profile > Notifications now (src/notificationsLogic.ts), saved through toggleAlert
  assert.match(app, /onSavePlans\(toggleAlert\(plans, alert\.flag\)\)/);
  assert.match(fs.readFileSync(new URL("../src/notificationsLogic.ts", import.meta.url), "utf8"), /flag: "expiryReminders"/);
  assert.match(app, /emergencyFund\(bankCash, recentSpending,/);
});

test("payslip contributions add to their account from the start date, like web", async () => {
  const { accountBalance } = await import("../src/wealthLogic.ts");
  const context = {
    accounts: [{ id: "bank", name: "Checking", type: "checking", openingBalance: 0 }, { id: "k", name: "401k", type: "investment", openingBalance: 100 }],
    transactions: [], transfers: [], ious: [], assets: [],
    paychecks: [{ id: "p", date: "2026-11-20", amount: 2000, recurrence: "biweekly", depositAccountId: "bank", assignedLineIds: [], contributions: [{ id: "c", accountId: "k", amount: 500, since: "2026-12-01" }] }],
    paycheckOccurrences: ["2026-11-20", "2026-12-04", "2026-12-18"].map((date, i) => ({ id: `o${i}`, seriesId: "p", date, amount: 2000, depositAccountId: "bank" }))
  };
  assert.equal(accountBalance("k", context, "2026-12-31"), 1100);
  assert.equal(accountBalance("bank", context, "2026-12-31"), 6000);
});
