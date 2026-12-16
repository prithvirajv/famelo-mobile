import assert from "node:assert/strict";
import test from "node:test";
import { analyzePrices } from "../src/priceLogic.ts";

const receipt = (id, merchant, date, items) => ({ id, merchant, date, items });

test("prices: per-unit price paid, earlier-purchase verdict, and the cheapest shop (the same rules as the web Prices page)", () => {
  const groups = analyzePrices([
    receipt("r1", "Costco", "2026-11-01", [{ name: "Eggs 5 dozen", product: "Eggs", qty: 5, unit: "dozen", amount: 12.5 }]),
    receipt("r2", "Aldi", "2026-11-15", [{ name: "Eggs 5 dozen", product: "Eggs", qty: 5, unit: "dozen", amount: 15 }]),
    receipt("r3", "Costco", "2026-12-01", [{ name: "Eggs 5 dozen", product: "Eggs", qty: 5, unit: "dozen", amount: 20 }, { name: "Milk", product: "Milk", qty: 1, unit: "gal", amount: 4 }])
  ]);
  const eggs = groups.find((group) => group.label.startsWith("Eggs"));
  assert.ok(eggs && eggs.count === 3);
  assert.equal(eggs.unitLabel, "per dozen");
  assert.equal(eggs.last.price, 4);
  assert.equal(eggs.verdict.kind, "dearer", "$4 a dozen against an earlier average of $2.75");
  assert.equal(eggs.cheapestShop && eggs.cheapestShop.shopName, "Aldi", "Aldi averages $3 a dozen, Costco $3.25");
  assert.equal(groups.find((group) => group.label === "Milk").verdict.kind, "first");
  assert.deepEqual(analyzePrices([]), []);
});
