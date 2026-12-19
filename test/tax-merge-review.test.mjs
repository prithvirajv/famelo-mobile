import test from "node:test";
import assert from "node:assert/strict";
import { taxTagComparison, taxMergeTags, restoreMergedTags, taxAutoReviewRows, taxAutoUndo } from "../src/taxSheetLogic.ts";

test("comparison puts last year's total beside each tag", () => {
  const rows = [
    { date: "2026-02-01", payee: "A", amount: 150, tags: ["medical"] }, { date: "2025-02-01", payee: "A", amount: 100, tags: ["medical"] },
    { date: "2026-03-01", payee: "B", amount: 40, tags: ["charity"] }
  ];
  assert.deepEqual(taxTagComparison(rows, 2026).map((e) => [e.tag, e.total, e.prevTotal, e.change]), [["medical", 150, 100, 50], ["charity", 40, 0, null]]);
});

test("merge moves one tag into another, keeps one when both, and Undo puts every charge back", () => {
  const rows = [
    { date: "2026-01-01", payee: "A", amount: 1, tags: ["Health", "family"] },
    { date: "2026-01-02", payee: "B", amount: 2, tags: ["health", "medical"], autoTax: { tags: ["health"], at: "2026-01-02" } },
    { date: "2026-01-03", payee: "C", amount: 3, tags: ["charity"] }
  ];
  const { transactions, changed } = taxMergeTags(rows, "health", "medical");
  assert.deepEqual(transactions.map((r) => r.tags), [["medical", "family"], ["medical"], ["charity"]]);
  assert.deepEqual(transactions[1].autoTax?.tags, ["medical"]);
  assert.deepEqual(rows[0].tags, ["Health", "family"], "the original list is not changed");
  assert.deepEqual(restoreMergedTags(transactions, changed).map((r) => r.tags), [["Health", "family"], ["health", "medical"], ["charity"]]);
  assert.equal(taxMergeTags(rows, "medical", "medical").changed.length, 0);
});

test("review lists unconfirmed automatic tags for 30 days; Undo removes only them and remembers a No", () => {
  const rows = [
    { date: "2026-12-10", payee: "CVS Pharmacy", amount: 14, tags: ["medical", "family"], autoTax: { tags: ["medical"], at: "2026-12-10" } },
    { date: "2026-12-11", payee: "Red Cross", amount: 20, tags: ["charity"], autoTax: { tags: ["charity"], at: "2026-12-11", confirmed: true } },
    { date: "2026-10-01", payee: "Old Clinic", amount: 50, tags: ["medical"], autoTax: { tags: ["medical"], at: "2026-10-01" } }
  ];
  assert.deepEqual(taxAutoReviewRows(rows, "2026-12-18").map((e) => e.index), [0]);
  const undone = taxAutoUndo(rows[0]);
  assert.deepEqual(undone.transaction.tags, ["family"]);
  assert.equal(undone.transaction.autoTax, undefined);
  assert.equal(undone.dismissKeys.length, 1);
  assert.match(undone.dismissKeys[0], /\|medical$/);
});
