import assert from "node:assert/strict";
import test from "node:test";
import { investmentsSummary } from "../src/investmentsLogic.ts";

test("investments: total, accounts biggest first with shares of the whole, gain from cost, and one position across accounts", () => {
  const assets = [
    { id: "cash", name: "Checking", value: 1000, assetClass: "cash" },
    { id: "a1", name: "VTI", symbol: "vti", shares: 10, price: 200, costBasis: 100, value: 0, assetClass: "stock", groupId: "g-brokerage", groupName: "Brokerage" },
    { id: "a2", name: "Apple", symbol: "AAPL", shares: 5, price: 100, value: 0, assetClass: "stock", groupId: "g-brokerage", groupName: "Brokerage" },
    { id: "r1", name: "VTI", symbol: "VTI", shares: 5, price: 200, value: 0, assetClass: "retirement", groupId: "g-401k", groupName: "401(k)" }
  ];
  const summary = investmentsSummary(assets);
  assert.equal(summary.total, 3500, "cash is not an investment");
  assert.deepEqual(summary.accounts.map((account) => [account.name, account.value]), [["Brokerage", 2500], ["401(k)", 1000]]);
  assert.equal(Math.round(summary.accounts[0].share * 100), 71);
  assert.deepEqual(summary.accounts[0].gain && [summary.accounts[0].gain.amount, Math.round(summary.accounts[0].gain.percent)], [1000, 100]);
  assert.equal(summary.accounts[1].gain, null, "no cost basis, no gain shown");
  assert.deepEqual(summary.positions.map((row) => [row.label, row.value]), [["VTI", 3000], ["AAPL", 500]]);
  assert.equal(summary.holdingCount, 3);
  assert.deepEqual(investmentsSummary(undefined), { total: 0, accounts: [], positions: [], holdingCount: 0 });
});
