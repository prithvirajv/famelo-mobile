import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { taxReadiness } from "../src/taxSheetLogic.ts";
import { noteFoldSummary } from "../src/notesLogic.ts";

const require = createRequire(import.meta.url);

const rows = () => [
  { date: "2026-02-01", payee: "Dr Smith Clinic", amount: 120, tags: ["medical"] },
  { date: "2026-03-01", payee: "Dr Smith Clinic", amount: 40, tags: ["medical"], receiptIds: ["r1"] },
  { date: "2026-04-01", payee: "Local Food Bank", amount: 300, tags: ["charity"], receiptIds: ["r2"] },
  { date: "2026-05-01", payee: "Corner Shop", amount: 20, tags: ["medicl"] },
  { date: "2026-06-01", payee: "Auto Pharmacy", amount: 30, tags: ["medical"], autoTax: { tags: ["medical"], at: "2026-06-02" } },
  { date: "2026-07-01", payee: "Dental Care Dentist", amount: 80 }
];

test("the phone's readiness check lists the same five kinds of problem as the web", () => {
  const check = taxReadiness(rows(), 2026);
  assert.equal(check.ready, false);
  assert.deepEqual(check.items.map((item) => item.key), ["noReceipt", "charityProof", "oneOff", "untagged", "unconfirmed"]);
  assert.equal(check.items[0].rows[0].payee, "Dr Smith Clinic", "the biggest charge with no receipt first");
});

test("the phone's readiness check agrees with the web's on the same charges", () => {
  const web = require("../../here-s-a-prompt-you-can/lib/tax-sheet.js");
  const strip = (check) => check.items.map((item) => [item.key, item.count, item.label, item.rows.map((row) => [row.payee, row.amount, row.tag])]);
  assert.deepEqual(strip(taxReadiness(rows(), 2026)), strip(web.taxReadiness(rows(), 2026)));
});

test("nothing tagged: no card; everything fine: ready", () => {
  assert.equal(taxReadiness([{ date: "2026-01-01", payee: "X", amount: 5 }], 2026).tagged, 0);
  const fine = [{ date: "2026-01-01", payee: "Dr Smith Clinic", amount: 120, tags: ["medical"], receiptIds: ["r"] }];
  assert.deepEqual(taxReadiness(fine, 2026).items, []);
  assert.equal(taxReadiness(fine, 2026).ready, true);
});

test("a folded note shows the same one-line summary as the web", () => {
  const base = { id: "n", title: "T", body: "", checklist: [] };
  assert.equal(noteFoldSummary({ ...base, body: "Pick up   the\nparcel" }), "Pick up the parcel");
  assert.equal(noteFoldSummary({ ...base }), "Empty note");
  assert.equal(noteFoldSummary({ ...base, checklist: [{ id: "a", text: "Milk", done: false }, { id: "b", text: "Eggs", done: true }] }), "1 open · 1 done");
  assert.equal(noteFoldSummary({ ...base, showChecklist: false, checklist: [{ id: "a", text: "Milk", done: false }] }), "Milk");
});
