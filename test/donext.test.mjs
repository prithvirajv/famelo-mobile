import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { aiReviewCounts, doNextList, setupChecklistVisible, setupSteps } from "../src/doNextLogic.ts";

const money = (value) => `$${value}`;

test("do next puts a money problem ahead of a chore, shows at most three, and each has one button", () => {
  const list = doNextList({
    money,
    cash: { floor: 500, dateLabel: "Dec 20" },
    cards: [{ id: "card:a:2026-12-20", name: "Visa", amount: 620, dateLabel: "Dec 20", daysAway: 3 }],
    overdue: [{ view: "calendar", count: 4 }, { view: "bills", count: 2 }],
    expiring: [{ name: "Passport", when: "expires in 20 days", expired: false }],
    review: { uncategorized: 0, picks: 1 },
    goals: []
  });
  assert.deepEqual(list.map((item) => item.key), ["cash", "card:card:a:2026-12-20", "bills"]);
  assert.ok(list.every((item) => item.action.label));
  assert.equal(list[1].action.dismiss, "card:a:2026-12-20");
  assert.match(list[2].title, /2 bills past due/);
});

test("do next is empty when nothing needs doing; uncategorized bank rows send you to Budget; a near goal shows", () => {
  assert.deepEqual(doNextList({ money, review: { uncategorized: 0, picks: 5 } }), []);
  const waiting = doNextList({ money, review: { uncategorized: 2, picks: 0 } })[0];
  assert.match(waiting.title, /2 bank transactions need a category/);
  assert.equal(waiting.action.view, "budget");
  const goal = doNextList({ money, goals: [{ name: "Trip", left: 300, dateLabel: "Jan 5", daysAway: 19 }, { name: "Far", left: 5, dateLabel: "Dec 1", daysAway: 300 }] });
  assert.deepEqual(goal.map((item) => item.title), ["Trip needs $300"]);
});

test("the review counts match the web: bank rows without a category, and unconfirmed unchanged AI picks in the last 30 days", () => {
  const rows = [
    { date: "2026-12-15", payee: "A", amount: -5, lineId: "", memo: "Needs a category", externalId: "x1" },
    { date: "2026-12-14", payee: "B", amount: -6, lineId: "l1", aiPick: { lineId: "l1", at: "2026-12-14" } },
    { date: "2026-12-13", payee: "C", amount: -7, lineId: "l1", aiPick: { lineId: "l1", at: "2026-12-13", confirmed: true } },
    { date: "2026-12-12", payee: "D", amount: -8, lineId: "l2", aiPick: { lineId: "l1", at: "2026-12-12" } },
    { date: "2026-12-11", payee: "E", amount: -9, lineId: "", memo: "typed by hand" },
    { date: "2026-10-01", payee: "F", amount: -1, lineId: "l1", aiPick: { lineId: "l1", at: "2026-10-01" } }
  ];
  assert.deepEqual(aiReviewCounts(rows, "2026-12-17"), { uncategorized: 1, picks: 1 });
});

test("the setup list ticks itself from the household, hides when done or dismissed, and remembers hiding in setupChecklist", () => {
  const empty = { household: { currency: "USD" }, accounts: [], paychecks: [], transactions: [], budget: { categories: [{ lines: [{ planned: 0 }] }] } };
  assert.equal(setupChecklistVisible(empty).done, 0);
  assert.equal(setupChecklistVisible(empty).next.view, "wealth");
  const partway = { ...empty, accounts: [{ id: "a" }], paychecks: [{ id: "p" }], budget: { categories: [{ lines: [{ planned: 50 }] }] } };
  const view = setupChecklistVisible(partway);
  assert.equal(view.done, 3);
  assert.equal(view.next.title, "Bring in transactions");
  assert.equal(setupChecklistVisible({ ...partway, transactions: [{ id: "t" }] }), null, "all four done");
  assert.equal(setupChecklistVisible({ ...empty, setupChecklist: { dismissed: true } }), null);
  assert.equal(setupSteps(empty).length, 4);
});

test("Home shows the setup list and Do next first, and routes their buttons", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /import \{ aiReviewCounts, doNextList, setupChecklistVisible \} from "\.\/src\/doNextLogic"/);
  assert.match(app, /setupChecklist: \{ dismissed: true \}/);
  assert.match(app, /dismissBudgetReminder\(state, item\.action\.dismiss\)/);
  assert.match(app, /onOpenBills=\{\(\) => setSubScreen\("bills"\)\} onOpenWealth=\{\(\) => setSubScreen\("wealth"\)\}/);
  const home = app.slice(app.indexOf("return <Page><Title eyebrow=\"HOUSEHOLD\">Today</Title>"));
  assert.ok(home.indexOf("GET SET UP") < home.indexOf("DO NEXT"));
  const logic = fs.readFileSync(new URL("../src/doNextLogic.ts", import.meta.url), "utf8");
  assert.doesNotMatch(logic, /^import (?!type)/m, "logic files do not import values from each other");
});
