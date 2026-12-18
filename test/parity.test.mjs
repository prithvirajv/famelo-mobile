// Web/phone parity: the phone copies each web rule by hand (no shared code between the repos), so this feeds the same generated data to both
// implementations and compares what they answer. It reads the web repo's lib/*.js from the sibling folder and is skipped when that is not there
// (for example in CI that only checks out this repo). A rule changed on one side and not the other fails here.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { oddCharges, repeatingCharges, repeatingNextDate } from "../src/outlookLogic.ts";
import { payslipSavingPerMonth } from "../src/forecastLogic.ts";
import { yearReview, yearReviewDefaultYear } from "../src/yearReviewLogic.ts";
import { allowanceOwed, allowanceInUse } from "../src/allowanceLogic.ts";
import { purchaseCheck, buySafeDate } from "../src/purchaseLogic.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const webLib = path.resolve(here, "../../here-s-a-prompt-you-can/lib");
const present = fs.existsSync(path.join(webLib, "recurring-charges.js"));
const require = createRequire(import.meta.url);
const web = (name) => require(path.join(webLib, name));
const skip = present ? false : "the web repo is not next to this one";

// A small seeded generator so a failure can be reproduced.
function rng(seed) { let value = seed; return () => { value = (value * 1664525 + 1013904223) % 4294967296; return value / 4294967296; }; }
const dayKey = (offset) => { const d = new Date(Date.UTC(2026, 11, 17)); d.setUTCDate(d.getUTCDate() - offset); return d.toISOString().slice(0, 10); };
const TODAY = "2026-12-17";

function transactions(seed) {
  const random = rng(seed);
  const rows = [];
  const payees = ["Power Co", "StreamBox Plus", "Corner Grocer", "Gym Club", "Water Dept", "Phone Plan", "Cafe", "Insurance Annual", "Pharmacy", "Pet Food"];
  payees.forEach((payee, index) => {
    const base = 10 + Math.floor(random() * 120);
    const count = 2 + Math.floor(random() * 9);
    const period = [30, 30, 7, 14, 365][Math.floor(random() * 5)];
    for (let n = 0; n < count; n += 1) {
      const wobble = Math.floor(random() * 4) - 2;
      const spike = random() < 0.12 ? 2 + random() * 4 : 1;
      const offset = Math.max(0, n * period + wobble + (n === 0 ? Math.floor(random() * 3) : 0));
      rows.push({ id: `t-${seed}-${index}-${n}`, payee, date: dayKey(offset), amount: Math.round(base * spike * (0.9 + random() * 0.2) * 100) / 100, accountId: "a" });
    }
  });
  return rows;
}

test("repeating charges, odd charges and next dates agree with the web on 40 generated ledgers", { skip }, () => {
  const webCharges = web("recurring-charges.js");
  for (let seed = 1; seed <= 40; seed += 1) {
    const rows = transactions(seed);
    // The web page sorts price rises first when it draws the card, the phone does it in the repeating-charges list itself, so compare by key.
    const key = (list) => list.map((item) => [item.key, item.payee, item.cadence, Math.round(item.amount * 100), item.lastDate, item.nextDate, Math.round(item.perYear), Boolean(item.rise), item.rise ? [item.rise.from, item.rise.to, item.rise.since] : null]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    assert.deepEqual(key(repeatingCharges(rows, TODAY)), key(webCharges.repeatingCharges(rows, TODAY)), `repeatingCharges, seed ${seed}`);
    for (const days of [2, 14]) {
      const norm = (list) => list.map((item) => [item.id, item.kind, item.payee, Math.round(item.amount * 100), item.date, Math.round(item.usual * 100)]);
      assert.deepEqual(norm(oddCharges(rows, TODAY, [], days)), norm(webCharges.oddCharges(rows, TODAY, [], days)), `oddCharges(${days}), seed ${seed}`);
    }
  }
  for (const [last, cadence, today] of [["2026-01-31", "monthly", "2026-01-31"], ["2026-03-10", "yearly", "2026-12-01"], ["2026-06-05", "monthly", "2026-12-01"], ["2024-02-29", "yearly", "2026-12-01"], ["2026-11-30", "monthly", "2026-12-17"]]) {
    assert.equal(repeatingNextDate(last, cadence, today), webCharges.repeatingNextDate(last, cadence, today), `${last} ${cadence}`);
  }
});

test("payslip saving per month agrees with the web for every pay cadence", { skip }, () => {
  const webForecast = web("forecast.js");
  const random = rng(7);
  for (let n = 0; n < 30; n += 1) {
    const paychecks = ["weekly", "biweekly", "monthly", "once", "bonus", "weekly"].map((recurrence, index) => ({
      id: `p${index}`, recurrence, endDate: random() < 0.2 ? "2026-01-01" : "",
      contributions: [{ id: "c", accountId: "x", amount: Math.round(random() * 90000) / 100, since: "2026-01-01" }, { id: "d", accountId: "y", amount: Math.round(random() * 5000) / 100, since: "2027-01-01" }]
    }));
    assert.equal(payslipSavingPerMonth(paychecks, TODAY), webForecast.payslipSavingPerMonth(paychecks, TODAY), `run ${n}`);
  }
});

test("year in review and the default year agree with the web", { skip }, () => {
  const webYear = web("year-review.js");
  const random = rng(11);
  for (let n = 0; n < 25; n += 1) {
    const months = Array.from({ length: 12 }, (_, index) => ({ month: `2026-${String(index + 1).padStart(2, "0")}`, income: Math.round(random() * 9000), expenses: Math.round(random() * 8000) }));
    const prior = Array.from({ length: 12 }, (_, index) => ({ month: `2025-${String(index + 1).padStart(2, "0")}`, income: Math.round(random() * 9000), expenses: Math.round(random() * 8000) }));
    const names = ["Food", "Housing", "Fun", "Travel", "Kids", "Health", "Gifts"];
    const cats = (scale) => names.filter(() => random() < 0.8).map((name) => ({ name, value: Math.round(random() * scale) }));
    const input = { year: 2026, months, priorMonths: n % 3 === 0 ? [] : prior, categories: cats(9000), priorCategories: cats(7000), netWorth: n % 4 === 0 ? null : { start: Math.round(random() * 50000), end: Math.round(random() * 90000) }, repeating: [{ payee: "Gym", perYear: 600 }, { payee: "Phone", perYear: 900 }] };
    assert.deepEqual(yearReview(input), webYear.yearReview(input), `run ${n}`);
  }
  for (const key of ["2026-12-01", "2026-11-30", "2027-01-05", "2027-12-31"]) assert.equal(yearReviewDefaultYear(key), webYear.yearReviewDefaultYear(key), key);
});

test("allowance totals agree with the web", { skip }, () => {
  const webAllowance = web("allowance.js");
  const random = rng(5);
  for (let n = 0; n < 25; n += 1) {
    const kids = [{ key: "k1", name: "Sam" }, { key: "k2", name: "Alex" }, { key: "k3", name: "Robin" }];
    const chores = Array.from({ length: 4 }, (_, index) => {
      const completedBy = {};
      for (let d = 0; d < 20; d += 1) if (random() < 0.4) completedBy[dayKey(d)] = kids.filter(() => random() < 0.5).map((kid) => kid.key);
      return { id: `c${index}`, title: `Chore ${index}`, reward: random() < 0.25 ? undefined : Math.round(random() * 500) / 100, assignees: kids.filter(() => random() < 0.7), completedBy };
    });
    const paid = random() < 0.5 ? {} : { k1: dayKey(8), k2: dayKey(3) };
    assert.deepEqual(allowanceOwed(chores, paid, TODAY), webAllowance.allowanceOwed(chores, paid, TODAY), `run ${n}`);
    assert.equal(allowanceInUse(chores), webAllowance.allowanceInUse(chores));
  }
});

test("the afford check agrees with the web", { skip }, () => {
  const webBuy = web("can-we-afford.js");
  const random = rng(3);
  const money = (value) => `$${Math.round(value)}`;
  for (let n = 0; n < 60; n += 1) {
    let balance = Math.round(random() * 4000);
    const days = Array.from({ length: 46 }, (_, index) => { balance += Math.round((random() - 0.55) * 400); return { date: dayKey(-index), balance }; });
    const input = {
      price: Math.round(random() * 1500), days: random() < 0.1 ? [] : days, floor: random() < 0.5 ? 0 : 500,
      line: random() < 0.5 ? null : { name: "Fun", planned: Math.round(random() * 600), spent: Math.round(random() * 700) },
      monthLeft: random() < 0.2 ? null : Math.round(random() * 3000),
      goals: random() < 0.5 ? [] : [{ name: "Trip", left: Math.round(random() * 900), dateLabel: "Feb 1", daysAway: Math.round(random() * 200) - 20 }], money
    };
    assert.deepEqual(purchaseCheck(input), webBuy.purchaseCheck(input), `run ${n}`);
    assert.deepEqual(buySafeDate(input.days, input.price, input.floor), webBuy.buySafeDate(input.days, input.price, input.floor));
  }
});

test("Do next and the unfinished-task count agree with the web", { skip }, async () => {
  const { doNextList } = await import("../src/doNextLogic.ts");
  const webNext = web("do-next.js");
  const webShared = web("shared-logic.js");
  const { unfinishedEarlierTasks } = await import("../src/planLogic.ts");
  const random = rng(9);
  const money = (value) => "$" + Math.round(value);
  for (let n = 0; n < 60; n += 1) {
    const inputs = {
      money,
      cash: random() < 0.4 ? { floor: 500, dateLabel: "Jan 3" } : null,
      cards: random() < 0.5 ? [{ id: "c1", name: "Visa", amount: Math.round(random() * 900), dateLabel: "Dec 20", daysAway: Math.floor(random() * 8) }] : [],
      overdue: [{ view: "bills", count: Math.floor(random() * 3) }, { view: "calendar", count: Math.floor(random() * 3) }, { view: "plan", count: Math.floor(random() * 3) }].filter((part) => part.count > 0), // the web only lists what is overdue
      expiring: random() < 0.3 ? [{ name: "Passport", when: "expires in 5 days", expired: random() < 0.5 }] : [],
      review: random() < 0.5 ? { uncategorized: Math.floor(random() * 4), picks: Math.floor(random() * 3) } : null,
      goals: random() < 0.5 ? [{ name: "Trip", left: 800, date: "2027-01-20", dateLabel: "Jan 20", daysAway: Math.floor(random() * 90) }] : []
    };
    const strip = (list) => list.map((item) => [item.key, item.score, item.title, item.key === "review" ? null : item.action && item.action.view]); // the review item scrolls on the web and opens Budget on the phone
    assert.deepEqual(strip(doNextList(inputs)), strip(webNext.doNextList(inputs)), "run " + n);
  }
  for (let n = 0; n < 40; n += 1) {
    const tasks = Array.from({ length: 12 }, (_, index) => {
      const anchorDate = dayKey(Math.floor(random() * 25) - 3);
      return { id: "t" + index, title: "x", notes: "", bucket: random() < 0.8 ? "daily" : "weekly", anchorDate, createdAt: anchorDate, recurrence: random() < 0.2 ? "weekly" : undefined, completedDates: random() < 0.3 ? [anchorDate] : [] };
    });
    assert.deepEqual(unfinishedEarlierTasks(tasks, TODAY).map((task) => task.id), webShared.unfinishedEarlierTasks(tasks, TODAY).map((task) => task.id), "tasks " + n);
  }
});
