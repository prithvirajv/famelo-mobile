import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { budgetFlow } from "../src/budgetLogic.ts";

test("budgetFlow: unallocated, categories largest first, nothing-planned left out, share of income", () => {
  const flow = budgetFlow([
    { name: "Food", lines: [{ planned: 400 }, { planned: "120.5" }] },
    { name: "Housing", lines: [{ planned: 2000 }] },
    { name: "Empty", lines: [{ planned: 0 }, {}] },
    { name: "Debt", lines: [] }
  ], 3000);
  assert.deepEqual(flow, { unallocated: 479.5, categories: [{ name: "Housing", planned: 2000, share: 67 }, { name: "Food", planned: 520.5, share: 17 }] });
});

test("budgetFlow: over-planned is negative, no income gives no shares, missing data is safe", () => {
  assert.equal(budgetFlow([{ name: "A", lines: [{ planned: 500 }] }], 400).unallocated, -100);
  assert.equal(budgetFlow([{ name: "A", lines: [{ planned: 500 }] }], 0).categories[0].share, 0);
  assert.deepEqual(budgetFlow(null, undefined), { unallocated: 0, categories: [] });
});

test("the web's Flow card gives the same totals", async () => {
  const web = fs.existsSync(new URL("../../here-s-a-prompt-you-can/app.js", import.meta.url));
  if (!web) return; // sibling web repo not present
  const app = fs.readFileSync(new URL("../../here-s-a-prompt-you-can/app.js", import.meta.url), "utf8");
  assert.match(app, /const unallocated = state\.budget\.income - plannedTotal\(\);/);
  assert.match(app, /\.filter\(\(category\) => category\.planned > 0\)\s*\.sort\(\(a, b\) => b\.planned - a\.planned\)/);
});

test("phone Budget shows the Flow card, and Calendar and Paychecks fold their long cards with one Export", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /<CollapsibleCard id="budget\.flow"/);
  assert.match(app, /<CollapsibleCard id="calendar\.rotation"/);
  assert.match(app, /<CollapsibleCard id="calendar\.exportimport"/);
  assert.match(app, /<CollapsibleCard id="paychecks\.add"/);
  assert.ok(!app.includes("Export .ics</Text>") && !app.includes("Export .csv</Text>"), "one Export button, format asked");
  assert.match(app, /Alert\.alert\("Export the calendar", "Which file\?"/);
});
