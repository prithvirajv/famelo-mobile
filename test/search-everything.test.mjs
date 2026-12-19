import test from "node:test";
import assert from "node:assert/strict";
import { globalSearchResults } from "../src/searchLogic.ts";

const state = {
  transactions: [
    { date: "2026-03-01", payee: "Corner Pharmacy", amount: 14.5, lineId: "l1", memo: "march refill", tags: ["medical"], categoryName: "Health", subcategoryName: "Medicine" },
    { date: "2026-03-02", payee: "Landlord", amount: 1850, lineId: "l2", memo: "", tags: [] }
  ],
  notes: { entries: [{ id: "n1", title: "Weekend", body: "", checklist: [{ id: "c1", text: "buy pharmacy gift card", done: false }], trashed: false }] },
  budget: { categories: [{ name: "Housing", color: "#000", lines: [{ id: "l2", name: "Rent", planned: 1850 }] }] },
  meals: { recipes: [{ id: "r1", name: "Turkey chili", ingredients: ["beans", "onion"] }] },
  ious: [{ id: "i1", person: "Sam", amount: 20, direction: "i_owe", reason: "Pharmacy run", settled: false }],
  calendar: { events: [{ id: "e1", title: "Dentist", date: "2026-04-02", type: "reminder" }] },
  goals: { netWorth: { assets: [{ name: "Old safe", value: 500 }], liabilities: [{ name: "Car loan", value: 900 }] } },
  decisions: []
};
const types = (query) => [...new Set(globalSearchResults(state, [], query).map((result) => result.type))];

test("every typed word has to match, in any order", () => {
  assert.deepEqual(types("pharmacy march"), ["Transaction"]);
  assert.deepEqual(types("march pharmacy"), ["Transaction"]);
  assert.deepEqual(types("1850 landlord"), ["Transaction"], "an amount and a payee together");
  assert.deepEqual(types("housing rent"), ["Budget line"], "a category and a line together");
});

test("it finds budget lines, recipes, shared expenses, calendar items, assets and debts, and checklist text in notes", () => {
  assert.deepEqual(types("pharmacy"), ["Transaction", "Note", "Shared expense"]);
  assert.deepEqual(types("chili"), ["Recipe"]);
  assert.deepEqual(types("dentist"), ["Calendar"]);
  assert.deepEqual(types("safe"), ["Asset"]);
  assert.deepEqual(types("loan"), ["Debt"]);
  assert.equal(globalSearchResults(state, [], "chili")[0].target, "screen:recipes");
  assert.deepEqual(globalSearchResults(state, [], "x"), [], "one character is too short");
});
