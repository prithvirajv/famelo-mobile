import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { purchaseCheck } from "../src/purchaseLogic.ts";
import { subscriptionReminderSet, buildSubscriptionReminder } from "../src/calendarLogic.ts";
import { repeatingCharges } from "../src/outlookLogic.ts";
import { unfinishedEarlierTasks } from "../src/planLogic.ts";
import { doNextList } from "../src/doNextLogic.ts";

const money = (value) => "$" + Math.round(value);
const days = (balances) => balances.map((balance, index) => ({ date: "2026-12-" + String(index + 1).padStart(2, "0"), balance }));

test("afford check: yes, tight, no, and the date it becomes safe", () => {
  const ok = purchaseCheck({ price: 100, days: days([2000, 1900, 1800]), floor: 500, line: { name: "Fun", planned: 300, spent: 50 }, monthLeft: 900, money });
  assert.equal(ok.verdict, "ok");
  const rows = days([1000, 900, 400, 400, 2500, 2500]);
  assert.equal(purchaseCheck({ price: 350, days: rows, floor: 100, money }).verdict, "tight");
  const no = purchaseCheck({ price: 600, days: rows, floor: 100, money });
  assert.equal(no.verdict, "no");
  assert.equal(no.safeDate.date, "2026-12-05");
  assert.equal(purchaseCheck({ price: 0, days: rows, money }), null);
});

test("a repeating charge knows its next date, and Remind me adds one reminder three days before, once", () => {
  const rows = [["2026-09-12", 9.99], ["2026-10-12", 9.99], ["2026-11-12", 9.99]].map(([date, amount], index) => ({ id: "t" + index, payee: "Streamly", date, amount, accountId: "a" }));
  const [item] = repeatingCharges(rows, "2026-12-01");
  assert.equal(item.nextDate, "2026-12-12");
  const user = { email: "me@example.com", name: "Me" };
  const event = buildSubscriptionReminder(item, "$9.99", "Dec 12", "2026-12-01", user, () => "e1");
  assert.equal(event.date, "2026-12-09");
  assert.equal(event.subscriptionKey, item.key);
  assert.match(event.title, /Keep or cancel Streamly\? It charges about \$9\.99 on Dec 12/);
  assert.equal(event.type, "reminder");
  assert.equal(subscriptionReminderSet([event], item.key, "2026-12-01"), true);
  assert.equal(subscriptionReminderSet([event], item.key, "2026-12-10"), false, "a reminder in the past does not count");
  assert.equal(subscriptionReminderSet([], item.key, "2026-12-01"), false);
  const soon = buildSubscriptionReminder({ ...item, nextDate: "2026-12-02" }, "$9.99", "Dec 2", "2026-12-01", user, () => "e2");
  assert.equal(soon.date, "2026-12-02", "when three days before is already past, it is set for tomorrow");
});

test("Do next lists unfinished Plan tasks from earlier days and the Plan tab opens from it", () => {
  const task = (id, anchorDate, extra = {}) => ({ id, title: id, notes: "", bucket: "daily", anchorDate, createdAt: anchorDate, ...extra });
  const tasks = [task("old", "2026-12-10"), task("done", "2026-12-10", { completedDates: ["2026-12-10"] }), task("ancient", "2026-11-01"), task("today", "2026-12-17"), task("rep", "2026-12-10", { recurrence: "weekly" })];
  assert.deepEqual(unfinishedEarlierTasks(tasks, "2026-12-17").map((entry) => entry.id), ["old"]);
  const [item] = doNextList({ overdue: [{ view: "plan", count: 2 }] });
  assert.equal(item.key, "plan");
  assert.equal(item.title, "2 unfinished tasks from earlier days");
  assert.equal(item.action.view, "plan");
  assert.deepEqual(doNextList({ overdue: [{ view: "plan", count: 0 }] }), []);
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /\{ view: "plan", count: unfinishedEarlierTasks\(privateData\.plans\.tasks, today\)\.length \}/);
  assert.match(app, /view === "budget" \|\| view === "plan"\) onGoTab\(view\)/);
});

test("Bills shows the afford card and the Remind me button", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /<AffordCard state=\{state\} \/>/);
  assert.match(app, /Can we afford this\?/);
  assert.match(app, /accessibilityLabel=\{`Remind me about \$\{item\.payee\}`\}/);
  assert.match(app, /<RepeatingChargesCard state=\{state\} user=\{user\} onSave=\{onSave\} \/>/);
});
