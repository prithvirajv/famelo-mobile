import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { safeToSpend } from "../src/purchaseLogic.ts";
import { monthEndWindow, monthEndSummary } from "../src/monthEndLogic.ts";
import { NOTIFICATION_ALERTS, notificationChannelsFor, notificationsSummary, setAlertChannel, toggleAlert } from "../src/notificationsLogic.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, "../../here-s-a-prompt-you-can");
const present = fs.existsSync(path.join(webRoot, "lib/month-end.js"));
const skip = present ? false : "the web repo is not next to this one";
const require = createRequire(import.meta.url);
function rng(seed) { let value = seed; return () => { value = (value * 1664525 + 1013904223) % 4294967296; return value / 4294967296; }; }
const day = (date, balance, events = []) => ({ date, balance, events });

test("safe to spend: the gap to the floor, what causes the low point, zero with a shortfall, null with nothing to look at", () => {
  const days = [day("2026-12-18", 2000), day("2026-12-19", 1800), day("2026-12-20", 900, [{ label: "Visa payment", amount: -900 }]), day("2026-12-21", 1500)];
  const safe = safeToSpend({ days, floor: 500 });
  assert.deepEqual([safe.amount, safe.short, safe.lowDate, safe.lowBalance, safe.today], [400, 0, "2026-12-20", 900, 2000]);
  assert.deepEqual(safe.because, { label: "Visa payment", amount: 900 });
  const short = safeToSpend({ days: [day("2026-12-18", 300), day("2026-12-19", 100)], floor: 500 });
  assert.deepEqual([short.amount, short.short], [0, 400]);
  assert.equal(safeToSpend({ days: [], floor: 0 }), null);
});

test("month-end window and summary", () => {
  assert.deepEqual(monthEndWindow("2026-12-31"), { show: true, monthKey: "2026-12", daysLeft: 0 });
  assert.equal(monthEndWindow("2026-12-28").show, true);
  assert.equal(monthEndWindow("2026-12-27").show, false);
  assert.equal(monthEndWindow("2028-02-26").show, true);
  const lines = [
    { name: "Groceries", planned: 600, spent: 680 }, { name: "Rent", planned: 1800, spent: 1800, dueDay: 1 }, { name: "Internet", planned: 80, spent: 0, dueDay: 21 },
    { name: "Fun", planned: 200, spent: 120, rolloverEnabled: true }, { name: "Unused", planned: 0, spent: 0 }
  ];
  const summary = monthEndSummary({ lines, uncategorized: 2 });
  assert.deepEqual([summary.planned, summary.spent, summary.left], [2680, 2600, 160]);
  assert.deepEqual(summary.over, { count: 1, total: 80, top: [{ name: "Groceries", by: 80 }] });
  assert.equal(summary.unpaid.count, 1);
  assert.equal(summary.carry.total, 80);
  assert.equal(summary.nothingToFix, false);
  assert.equal(monthEndSummary({ lines: [{ name: "Fun", planned: 100, spent: 100 }] }).nothingToFix, true);
});

test("notifications: both channels by default, each can be dropped but never both, and the summary says where each alert goes", () => {
  assert.deepEqual(notificationChannelsFor({}, "billReminders"), { email: true, phone: true });
  const emailOnly = setAlertChannel({ billReminders: true }, "billReminders", "phone", false);
  assert.deepEqual(emailOnly.alertChannels, { billReminders: { email: true, phone: false } });
  assert.equal(setAlertChannel(emailOnly, "billReminders", "email", false), null, "neither is not allowed");
  assert.deepEqual(setAlertChannel(emailOnly, "billReminders", "phone", true).alertChannels.billReminders, { email: true, phone: true });
  assert.equal(setAlertChannel({}, "oddChargeAlerts", "email", false).alertChannels.oddChargeAlerts.phone, true);
  assert.equal(toggleAlert({}, "weeklyDigest").weeklyDigest, true);
  assert.equal(toggleAlert({ weeklyDigest: true }, "weeklyDigest").weeklyDigest, false);
  assert.equal(notificationsSummary({}), "Nothing is switched on yet. Tick the ones you want.");
  assert.equal(notificationsSummary({ billReminders: true, oddChargeAlerts: true, weeklyDigest: true, alertChannels: { billReminders: { email: true, phone: false } } }), "You will get: bills (email), unusual charges (email and phone), sunday summary (email).");
  assert.deepEqual(NOTIFICATION_ALERTS.map((alert) => alert.flag), ["overspendAlert", "billReminders", "expiryReminders", "oddChargeAlerts", "weeklyDigest"]);
});

test("the phone's alert list and wording match the web's Notifications panel and the server's channel rules", { skip }, () => {
  const web = fs.readFileSync(path.join(webRoot, "app.js"), "utf8");
  const { PHONE_ALERTS } = require(path.join(webRoot, "server/alert-channels.js"));
  const phoneFlags = NOTIFICATION_ALERTS.filter((alert) => alert.phone).map((alert) => alert.flag);
  assert.deepEqual(phoneFlags.slice().sort(), PHONE_ALERTS.slice().sort(), "the same alerts can reach a phone");
  for (const alert of NOTIFICATION_ALERTS) {
    assert.ok(web.includes(`flag: "${alert.flag}"`), `${alert.flag} is on the web panel`);
    assert.ok(web.includes(`title: "${alert.title}"`) && web.includes(alert.detail), `${alert.flag} reads the same`);
  }
  const { alertChannels } = require(path.join(webRoot, "server/alert-channels.js"));
  for (const [email, phone] of [[true, true], [true, false], [false, true], [undefined, undefined]]) {
    const plans = { alertChannels: { billReminders: { email, phone } } };
    assert.deepEqual(alertChannels(plans, "billReminders"), notificationChannelsFor(plans, "billReminders"), JSON.stringify([email, phone]));
  }
});

test("safe to spend and month-end agree with the web on generated data", { skip }, () => {
  const webBuy = require(path.join(webRoot, "lib/can-we-afford.js"));
  const webMonth = require(path.join(webRoot, "lib/month-end.js"));
  const random = rng(21);
  for (let n = 0; n < 60; n += 1) {
    let balance = Math.round(random() * 3000);
    const days = Array.from({ length: 46 }, (_, index) => {
      balance += Math.round((random() - 0.55) * 500);
      return day("2026-12-" + String((index % 28) + 1).padStart(2, "0"), balance, random() < 0.2 ? [{ label: "Bill " + index, amount: -Math.round(random() * 600) }] : []);
    });
    const floor = random() < 0.5 ? 0 : 500;
    assert.deepEqual(safeToSpend({ days, floor }), webBuy.safeToSpend({ days, floor }), "safe " + n);
    const lines = Array.from({ length: 8 }, (_, index) => ({ name: "L" + index, planned: Math.round(random() * 700), spent: Math.round(random() * 800), rolloverEnabled: random() < 0.4, dueDay: random() < 0.4 ? 1 + Math.floor(random() * 28) : undefined }));
    const uncategorized = Math.floor(random() * 4);
    assert.deepEqual(monthEndSummary({ lines, uncategorized }), webMonth.monthEndSummary({ lines, uncategorized }), "month " + n);
  }
});

test("Home shows safe to spend and the month-end card, and Profile has the Notifications card", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /SAFE TO SPEND TODAY/);
  assert.match(app, /MONTH ENDS \{monthEnd\.when\.toUpperCase\(\)\}/);
  assert.match(app, /monthEndSeen: \[\.\.\.\(state\.goals\?\.monthEndSeen \|\| \[\]\), monthEnd\.monthKey\]/);
  assert.match(app, /<Text style=\{styles\.cardTitle\}>Notifications<\/Text>/);
  assert.match(app, /setAlertChannel\(plans, alert\.flag, "email", !channels\.email\)/);
  assert.doesNotMatch(app, /Expiring documents<\/Text>\s*<Text style=\{styles\.muted\}>An email and phone notification/, "the single expiry switch was replaced by the list");
});
