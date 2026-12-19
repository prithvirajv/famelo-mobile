import test from "node:test";
import assert from "node:assert/strict";
import { homeSinceItems } from "../src/sinceLogic.ts";

const tx = [
  { date: "2026-12-10", amount: 30, externalId: "sf:1" },
  { date: "2026-12-12", amount: 20, externalId: "sf:2" },
  { date: "2026-12-12", amount: 99 },
  { date: "2026-12-01", amount: 5, externalId: "sf:0" },
  { date: "2026-12-11", amount: 15, autoTax: { tags: ["medical"], at: "2026-12-11T08:00:00Z" } }
];
const ious = [{ date: "2026-12-11", settled: false }, { date: "2026-12-11", settled: true }, { date: "2026-12-01", settled: false }];

test("counts only what arrived after the last Got it", () => {
  const items = homeSinceItems(tx, ious, "2026-12-05", "2026-12-15", (value) => `$${value}`);
  assert.deepEqual(items.map((item) => [item.kind, item.text]), [
    ["bank", "2 new bank transactions · $50 spent"],
    ["iou", "1 shared expense added"],
    ["tax", "1 charge tagged for the Tax sheet"]
  ]);
});

test("nothing new means no card, and the day itself does not count", () => {
  assert.deepEqual(homeSinceItems(tx, ious, "2026-12-15", "2026-12-15"), []);
  assert.deepEqual(homeSinceItems([{ date: "2026-12-05", externalId: "x", amount: 1 }], [], "2026-12-05", "2026-12-15"), []);
});
