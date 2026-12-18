import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { billDrift, yearlyAhead } from "../src/outlookLogic.ts";
import { taxTagSuggestions, taxSummaryHtml, taxPrintDocument } from "../src/taxSheetLogic.ts";
import { tagTransactions, restoreTransactionTags, setLinePlanned } from "../src/budgetLogic.ts";
import { shouldCoverScreen } from "../src/appLockLogic.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const webLib = path.resolve(here, "../../here-s-a-prompt-you-can/lib");
const present = fs.existsSync(path.join(webLib, "tax-sheet.js")) && fs.existsSync(path.join(webLib, "recurring-charges.js"));
const require = createRequire(import.meta.url);
const web = (name) => require(path.join(webLib, name));
const skip = present ? false : "the web repo is not next to this one";

const ledger = [
  { date: "2026-02-01", payee: "City Pharmacy #4", amount: 30, lineId: "h" },
  { date: "2026-03-01", payee: "City Pharmacy #4", amount: 20, lineId: "h" },
  { date: "2026-04-01", payee: "Red Cross", amount: 50, tags: ["Charity"], lineId: "g" },
  { date: "2026-05-01", payee: "Red Cross", amount: 25, lineId: "g" },
  { date: "2026-05-02", payee: "Cafe Nero", amount: 5 },
  { date: "2025-05-02", payee: "Corner Clinic", amount: 80 },
  { date: "2026-06-01", payee: "Gym Club", amount: 40, tags: ["fitness"] },
  { date: "2026-07-01", payee: "Gym Club", amount: 40 },
  { date: "2026-08-01", payee: "City Pharmacy #4", amount: -12, lineId: "h" }
];
const lines = [
  { id: "u", name: "Utilities", planned: 100, dueDay: 5 }, { id: "r", name: "Rent", planned: 1000, dueDay: 1 }, { id: "n", name: "Fun", planned: 50 },
  { id: "x", name: "Gym", planned: 40, dueDay: 9, notABill: true }, { id: "s", name: "Split", planned: 100, dueDay: 3 }
];
const monthRows = (lineId, amounts) => ["2026-09", "2026-10", "2026-11"].map((month, index) => ({ date: `${month}-05`, payee: "P", amount: amounts[index], lineId }));
const yearly = [
  { date: "2024-03-10", payee: "Car Insurance", amount: 500 }, { date: "2025-03-10", payee: "Car Insurance", amount: 500 },
  { date: "2024-02-20", payee: "Domain Name", amount: 20 }, { date: "2025-02-20", payee: "Domain Name", amount: 20 },
  { date: "2024-11-01", payee: "Club Fees", amount: 90 }, { date: "2025-11-01", payee: "Club Fees", amount: 90 }
];
const split = ["2026-09", "2026-10", "2026-11"].map((month) => ({ date: `${month}-03`, payee: "P", amount: 300, lineId: "other", splits: [{ lineId: "s", amount: 150 }, { lineId: "other", amount: 150 }] }));
const drifting = [...monthRows("u", [120, 130, 125]), ...monthRows("r", [1000, 1004, 1000]), ...monthRows("n", [90, 90, 90]), ...monthRows("x", [90, 90, 90]), { date: "2026-12-02", payee: "P", amount: 500, lineId: "u" }];

test("tax suggestions group payees that look medical or charitable, or were tagged before", () => {
  const found = taxTagSuggestions(ledger, 2026);
  assert.deepEqual(found.map((item) => [item.payee, item.tag, item.why, item.count, item.total, item.indexes]), [["City Pharmacy #4", "medical", "looks like", 2, 50, [0, 1]], ["Red Cross", "charity", "learned", 1, 25, [3]]]);
  assert.deepEqual(taxTagSuggestions(ledger, 2026, ["citypharmacy|medical"]).map((item) => item.tag), ["charity"]);
});

test("tagging a suggestion adds the tag and Undo restores the old tags", () => {
  const state = { transactions: ledger.map((row) => ({ ...row })), budget: { categories: [] } };
  const tagged = tagTransactions(state, [0, 1], "medical");
  assert.deepEqual([tagged.transactions[0].tags, tagged.transactions[1].tags, tagged.transactions[2].tags], [["medical"], ["medical"], ["Charity"]]);
  const before = [[0, []], [1, []]];
  const restored = restoreTransactionTags(tagged, before);
  assert.deepEqual([restored.transactions[0].tags, restored.transactions[1].tags], [[], []]);
  const planned = setLinePlanned({ budget: { categories: [{ name: "A", color: "", lines: [{ id: "u", name: "U", planned: 100 }] }] }, transactions: [] }, "u", 125);
  assert.equal(planned.budget.categories[0].lines[0].planned, 125);
});

test("tax summary page escapes text and is one section per tag", () => {
  const rows = [{ date: "2026-02-01", payee: "A <b>&</b> Clinic", amount: 1234.5, tags: ["medical"], lineId: "h" }, { date: "2026-03-01", payee: "Red Cross", amount: 10, tags: ["charity"], lineId: "g" }];
  const html = taxSummaryHtml(rows, 2026, { lineName: () => "Health", currency: "USD", householdName: "Smith & Co" });
  assert.match(html, /<h2>medical: \$1,234\.50 \(1 transaction\)<\/h2>/);
  assert.match(html, /A &lt;b&gt;&amp;&lt;\/b&gt; Clinic/);
  assert.ok(!taxSummaryHtml(rows, 2026, { tags: ["charity"] }).includes("medical"));
  assert.match(taxPrintDocument(html), /^<!doctype html>.*<body><h1>Tax summary 2026<\/h1>/s);
});

test("plan check and yearly charges ahead", () => {
  assert.deepEqual(billDrift(drifting, lines, "2026-12-10").map((item) => [item.name, item.planned, item.suggested, item.months]), [["Utilities", 100, 125, [125, 130, 120]]]);
  assert.deepEqual(billDrift(drifting, lines, "2026-12-10", ["u:125"]), []);
  assert.deepEqual(billDrift(monthRows("u", [120, 0, 125]), lines, "2026-12-10"), []);
  assert.deepEqual(billDrift(split, lines, "2026-12-10").map((item) => item.suggested), [150]);
  assert.deepEqual(yearlyAhead(yearly, "2026-02-01").map((item) => [item.payee, item.nextDate, item.daysAway]), [["Domain Name", "2026-02-20", 19], ["Car Insurance", "2026-03-10", 37]]);
  assert.deepEqual(yearlyAhead(yearly, "2026-02-01", ["domainname"]).map((item) => item.payee), ["Car Insurance"]);
  assert.deepEqual(yearlyAhead(yearly, "2026-02-01", [], 30).map((item) => item.payee), ["Domain Name"]);
});

test("the screen is covered whenever the lock is on and the app is not in front", () => {
  assert.equal(shouldCoverScreen(true, "inactive"), true);
  assert.equal(shouldCoverScreen(true, "background"), true);
  assert.equal(shouldCoverScreen(true, "active"), false);
  assert.equal(shouldCoverScreen(false, "background"), false);
});

test("the lock prompt is opened once per lock, not by every re-render, and the new cards are on the screens", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /onUnlockRef\.current = onUnlock/);
  assert.match(app, /useEffect\(\(\) => \{ if \(visible\) void unlock\(\); \}, \[visible, unlock\]\)/);
  assert.match(app, /shouldCoverScreen\(appLockOnRef\.current, nextState\)/);
  assert.match(app, /<BillDriftCard state=\{state\} onSave=\{onSave\} \/>/);
  assert.match(app, /<YearlyAheadCard state=\{state\} \/>/);
  assert.match(app, /Print\.printAsync\(/);
  assert.match(app, /taxTagSuggestions\(state\.transactions, year/);
});

test("suggestions, summary page, plan check and yearly charges agree with the web", { skip }, () => {
  const webTax = web("tax-sheet.js");
  const webRec = web("recurring-charges.js");
  assert.deepEqual(taxTagSuggestions(ledger, 2026), webTax.taxTagSuggestions(ledger, 2026));
  assert.deepEqual(taxTagSuggestions(ledger, 2026, ["redcross|charity"]), webTax.taxTagSuggestions(ledger, 2026, ["redcross|charity"]));
  const names = { g: "Gifts", h: "Health" };
  const tagged = ledger.map((row, index) => (index < 2 ? { ...row, tags: ["medical"] } : row));
  for (const options of [{ lineName: (id) => names[id], currency: "USD", householdName: "Smith & Co" }, { tags: ["charity"], currency: "EUR" }]) {
    assert.equal(taxSummaryHtml(tagged, 2026, options), webTax.taxSummaryHtml(tagged, 2026, options));
  }
  for (const today of ["2026-12-10", "2027-01-10", "2026-11-30"]) {
    assert.deepEqual(billDrift(drifting, lines, today), webRec.billDrift(drifting, lines, today), today);
    assert.deepEqual(billDrift(split, lines, today), webRec.billDrift(split, lines, today), `split ${today}`);
  }
  for (const [today, days] of [["2026-02-01", 90], ["2026-02-01", 30], ["2026-12-15", 90]]) {
    assert.deepEqual(yearlyAhead(yearly, today, [], days), webRec.yearlyAhead(yearly, today, [], days), `${today} ${days}`);
  }
});

test("the Tax sheet card starts collapsed and the choice is remembered on the phone", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /<CollapsibleCard id="reports\.tax" label="TAX TIME" title=\{`Tax sheet for \$\{year\}`\} startCollapsed/);
  assert.match(app, /AsyncStorage\.setItem\(CARD_COLLAPSE_KEY/);
  assert.match(app, /accessibilityLabel=\{`\$\{collapsed \? "Show" : "Hide"\} \$\{title\}`\}/);
});

test("the Tax sheet card has one Export button that opens the list, not separate Share buttons", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /accessibilityLabel="Export the tax sheet"/);
  assert.match(app, /const \[exportOpen, setExportOpen\] = useState\(false\)/);
  assert.ok(!app.includes("<Text style={styles.primaryButtonText}>Share all tags (CSV)</Text>"));
  assert.ok(!/Share \{entry\.tag\}/.test(app));
});
