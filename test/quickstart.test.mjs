import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { wealthQuickAdds, addQuickAccount, payslipSuggestion, addContribution, updateContribution, removeContribution, aiReviewRows, categorizeReviewRow, confirmAiPicks } from "../src/quickStartLogic.ts";
import { searchJumpResults, SEARCH_SUGGESTED } from "../src/searchLogic.ts";

const account = (id, name, type = "checking", extra = {}) => ({ id, name, type, openingBalance: 0, netWorthAssetId: "", netWorthLiabilityId: "", createdAt: "2026-01-01", ...extra });
const base = (extra = {}) => ({ household: { currency: "USD" }, accounts: [], paychecks: [], paycheckOccurrences: [], transactions: [], ...extra });

test("quick add offers only the accounts a household does not have, and adds one with a zero balance", () => {
  assert.deepEqual(wealthQuickAdds([]).map((item) => item.name), ["Checking", "Savings", "401(k)", "ESPP"]);
  assert.deepEqual(wealthQuickAdds([account("a", "Everyday"), account("b", "Fidelity 401k", "investment")]).map((item) => item.name), ["Savings", "ESPP"]);
  const next = addQuickAccount(base(), { name: "ESPP", type: "investment" }, "account-1", "2026-12-17");
  assert.deepEqual(next.accounts.map((item) => [item.id, item.name, item.type, item.openingBalance]), [["account-1", "ESPP", "investment", 0]]);
});

test("the payslip suggestion names unfed 401(k)/ESPP accounts and targets the first repeating paycheck", () => {
  const state = base({ accounts: [account("k", "My 401(k)", "investment"), account("e", "ESPP", "investment"), account("c", "Checking")], paychecks: [{ id: "p1", name: "Bonus", date: "2026-03-01", amount: 1, recurrence: "bonus", assignedLineIds: [] }, { id: "p2", name: "Salary", date: "2026-01-01", amount: 2000, recurrence: "biweekly", assignedLineIds: [] }] });
  const hint = payslipSuggestion(state);
  assert.deepEqual(hint.waiting.map((item) => item.id), ["k", "e"]);
  assert.equal(hint.target.id, "p2");
  const fed = addContribution(state, "p2", "k", "c1", "2026-12-17");
  assert.deepEqual(payslipSuggestion(fed).waiting.map((item) => item.id), ["e"]);
  assert.equal(payslipSuggestion({ ...state, paychecks: [] }), null);
});

test("contributions can be added, edited (never below zero) and removed on one paycheck only", () => {
  let state = base({ paychecks: [{ id: "p1", date: "2026-01-01", amount: 1, assignedLineIds: [] }, { id: "p2", date: "2026-01-01", amount: 1, assignedLineIds: [] }] });
  state = addContribution(state, "p1", "k", "c1", "2026-12-17");
  assert.deepEqual(state.paychecks[0].contributions, [{ id: "c1", accountId: "k", amount: 0, since: "2026-12-17" }]);
  state = updateContribution(state, "p1", "c1", { amount: 400, since: "2026-06-01" });
  state = updateContribution(state, "p1", "c1", { amount: -5 });
  assert.deepEqual(state.paychecks[0].contributions[0], { id: "c1", accountId: "k", amount: 0, since: "2026-06-01" });
  state = updateContribution(state, "p1", "c1", { amount: 400, accountId: "e" });
  assert.equal(state.paychecks[0].contributions[0].accountId, "e");
  assert.equal(state.paychecks[1].contributions, undefined);
  assert.deepEqual(removeContribution(state, "p1", "c1").paychecks[0].contributions, []);
});

test("review rows, changing a category and confirming match the web rules", () => {
  const rows = [
    { date: "2026-12-15", payee: "A", amount: -5, lineId: "", memo: "Needs a category", externalId: "x1" },
    { date: "2026-12-14", payee: "B", amount: -6, lineId: "l1", aiPick: { lineId: "l1", at: "2026-12-14" } },
    { date: "2026-12-13", payee: "C", amount: -7, lineId: "l1", aiPick: { lineId: "l1", at: "2026-12-13", confirmed: true } }
  ];
  const review = aiReviewRows(rows, "2026-12-17");
  assert.deepEqual([review.uncategorized.map((item) => item.index), review.picks.map((item) => item.index)], [[0], [1]]);
  const state = base({ transactions: rows });
  const changed = categorizeReviewRow(state, 0, "l2", { categoryName: "Food", subcategoryName: "Dining" });
  assert.equal(changed.transactions[0].lineId, "l2");
  assert.equal(changed.transactions[0].memo, "Categorized by you");
  assert.equal(changed.transactions[0].subcategoryName, "Dining");
  assert.equal(state.transactions[0].lineId, "", "the old state is untouched");
  const confirmed = confirmAiPicks(state, [1, 2, 0]);
  assert.equal(confirmed.confirmed, 1, "only an unconfirmed AI pick counts");
  assert.equal(confirmed.state.transactions[1].aiPick.confirmed, true);
  assert.equal(aiReviewRows(confirmed.state.transactions, "2026-12-17").picks.length, 0);
});

test("the search launcher: suggestions with nothing typed, pages/commands/accounts by words, at most 8", () => {
  assert.equal(searchJumpResults("").length, SEARCH_SUGGESTED.length);
  assert.ok(searchJumpResults("").every((item) => item.type === "Do"));
  const forecast = searchJumpResults("forecast");
  assert.deepEqual(forecast.map((item) => item.target), ["screen:forecast", "screen:forecast"]);
  assert.equal(searchJumpResults("401k")[0].target, "screen:paychecks");
  assert.deepEqual(searchJumpResults("visa", [{ name: "Chase Visa", type: "credit_card" }, { name: "Savings" }]).map((item) => [item.type, item.target]).filter((item) => item[0] === "Account"), [["Account", "screen:bills"]]);
  assert.ok(searchJumpResults("a").length <= 8);
});

test("the phone wires all of it: quick add, payslip editor, review card, search jumps and the undo bar", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /wealthQuickAdds\(accounts\)/);
  assert.match(app, /payslipSuggestion\(state\)/);
  assert.match(app, /removeContribution\(state, paycheck\.id, item\.id\)/);
  assert.match(app, /Check what was sorted for you/);
  assert.match(app, /onJump=\{\(target\) =>/);
  assert.match(app, /offerUndo\("Removed that pay date\./);
  assert.match(app, /bar\.restore\(stateLatest\.current as HouseholdState\)/);
  for (const file of ["quickStartLogic.ts", "searchLogic.ts"]) {
    assert.doesNotMatch(fs.readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"), /^import (?!type)/m, `${file} imports no values`);
  }
});
