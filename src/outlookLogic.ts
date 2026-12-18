// "Looking ahead", ported from web (lib/cash-outlook.js, lib/recurring-charges.js, lib/expiry.js and their gathering code in app.js): the cash
// outlook with card payment dates, charges that repeat, the emergency fund and expiring documents. Logic files do not import values from each
// other, so the few date rules needed are copied here.
import type { HouseholdState, Paycheck, RecurringExpense, Transaction } from "./types";

export const CASH_OUTLOOK_DAYS = 45;
const EVERYDAY_WINDOW = 90;
const CARD_PAYMENT = /\b(credit card|card ?payment|crd ?(e?pay|autopay)|payment to .*card|autopay payment)\b/i;

const pad = (value: number) => String(value).padStart(2, "0");
const parts = (dateKey: string): [number, number, number] => {
  const [year = 1970, month = 1, day = 1] = dateKey.split("-").map(Number);
  return [year, month, day];
};
export function cashAddDays(dateKey: string, days: number): string {
  const [year, month, day] = parts(dateKey);
  const moved = new Date(Date.UTC(year, month - 1, day + days));
  return `${moved.getUTCFullYear()}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}`;
}
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const lastDayOf = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

// Every date in [first, end] on which something repeating weekly, every two weeks or monthly from `anchor` falls (once-only: the anchor itself).
function repeatDates(anchor: string, recurrence: string, endDate: string | undefined, first: string, end: string): string[] {
  if (!anchor) return [];
  const limit = endDate && end > endDate ? endDate : end;
  if (recurrence === "weekly" || recurrence === "biweekly") {
    const dates: string[] = [];
    for (let cursor = anchor; cursor <= limit; cursor = cashAddDays(cursor, recurrence === "weekly" ? 7 : 14)) if (cursor >= first) dates.push(cursor);
    return dates;
  }
  if (recurrence === "monthly") {
    const [year, month, day] = parts(anchor);
    const dates: string[] = [];
    for (let step = 0; ; step += 1) {
      const at = year * 12 + (month - 1) + step;
      const y = Math.floor(at / 12);
      const m = (at % 12) + 1;
      const key = `${y}-${pad(m)}-${pad(Math.min(day, lastDayOf(y, m)))}`;
      if (key > limit) return dates;
      if (key >= first) dates.push(key);
    }
  }
  return anchor >= first && anchor <= limit ? [anchor] : [];
}

export type CashEvent = { date: string; label: string; amount: number; kind: "pay" | "bill" | "scheduled" | "card"; late?: boolean };
export type CashBill = { id: string; name: string; amount: number; dueDay?: number; paid?: boolean; left?: number; nextDue?: string };

export function cashEverydaySpending(rows: Array<Partial<Transaction>>, accountIds: string[], skipLineIds: string[], today: string, skipPayees: string[] = []): number {
  const since = cashAddDays(today, -EVERYDAY_WINDOW);
  const scheduled = new Set(skipPayees.map((payee) => String(payee || "").trim().toLowerCase()).filter(Boolean));
  const out = rows.filter((row) => accountIds.includes(row.accountId || "") && String(row.date) > since && String(row.date) <= today
    && Number(row.amount) > 0 && !row.notSpending && !skipLineIds.includes(row.lineId || "") && !row.recurringId && !scheduled.has(String(row.payee || "").trim().toLowerCase()));
  if (!out.length) return 0;
  const sorted = out.map((row) => Number(row.amount)).sort((a, b) => a - b);
  const cap = Math.max(2000, (sorted[Math.floor(sorted.length / 2)] ?? 0) * 10);
  const usual = out.filter((row) => CARD_PAYMENT.test(String(row.payee || "")) || (Number(row.amount) <= cap && !/\btransfer\b/i.test(String(row.payee || ""))));
  if (!usual.length) return 0;
  const first = out.reduce((earliest, row) => (String(row.date) < earliest ? String(row.date) : earliest), today);
  const span = daysBetween(first, today) + 1;
  if (span < 30) return 0;
  return usual.reduce((sum, row) => sum + Number(row.amount), 0) / span;
}

export function cashComing({ today, days = CASH_OUTLOOK_DAYS, accountIds, paychecks, bills, scheduled }: { today: string; days?: number; accountIds: string[]; paychecks: Paycheck[]; bills: CashBill[]; scheduled: RecurringExpense[] }): CashEvent[] {
  const first = cashAddDays(today, 1);
  const end = cashAddDays(today, days);
  const events: CashEvent[] = [];
  paychecks.forEach((paycheck) => {
    const account = paycheck.depositAccountId || paycheck.autoDetected?.accountId;
    if (account && !accountIds.includes(account)) return;
    repeatDates(paycheck.date, paycheck.recurrence || "once", paycheck.endDate, first, end)
      .forEach((date) => events.push({ date, label: paycheck.name || "Pay", amount: Number(paycheck.amount) || 0, kind: "pay" }));
  });
  bills.forEach((bill) => {
    if (!(bill.amount > 0)) return;
    if (bill.nextDue !== undefined) {
      if (bill.nextDue >= first && bill.nextDue <= end) events.push({ date: bill.nextDue, label: bill.name, amount: -bill.amount, kind: "bill" });
      return;
    }
    let [year, month] = parts(today);
    for (let step = 0; ; step += 1) {
      const due = `${year}-${pad(month)}-${pad(Math.min(bill.dueDay || 1, lastDayOf(year, month)))}`;
      if (due > end) break;
      if (step === 0) {
        if (!bill.paid) events.push({ date: due < first ? first : due, label: bill.name, amount: -(bill.left ?? bill.amount), kind: "bill", late: due <= today });
      } else events.push({ date: due, label: bill.name, amount: -bill.amount, kind: "bill" });
      month += 1;
      if (month > 12) { month = 1; year += 1; }
    }
  });
  const billLines = bills.map((bill) => bill.id);
  scheduled.forEach((item) => {
    if (billLines.includes(item.lineId) || (item.accountId && !accountIds.includes(item.accountId))) return;
    repeatDates(item.anchorDate, item.recurrence, item.endDate, first, end)
      .forEach((date) => events.push({ date, label: item.payee || "Scheduled payment", amount: -(Number(item.amount) || 0), kind: "scheduled" }));
  });
  return events.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
}

export type CashDay = { date: string; balance: number };
export function cashOutlook({ today, days = CASH_OUTLOOK_DAYS, startBalance, events, everydayPerDay = 0, floor = 0 }: { today: string; days?: number; startBalance: number; events: CashEvent[]; everydayPerDay?: number; floor?: number }) {
  let balance = Number(startBalance) || 0;
  const list: CashDay[] = [{ date: today, balance }];
  for (let offset = 1; offset <= days; offset += 1) {
    const date = cashAddDays(today, offset);
    balance += events.filter((event) => event.date === date).reduce((sum, event) => sum + event.amount, 0) - everydayPerDay;
    list.push({ date, balance });
  }
  const start: CashDay = { date: today, balance: Number(startBalance) || 0 };
  const lowest = list.reduce((low, day) => (day.balance < low.balance ? day : low), start);
  return { days: list, lowest, below: list.find((day) => day.balance < floor) || null, end: list[list.length - 1] ?? start };
}

export function cardDueDates(dueDay: number, today: string, end: string): string[] {
  let [year, month] = parts(today);
  const dates: string[] = [];
  for (;;) {
    const due = `${year}-${pad(month)}-${pad(Math.min(dueDay, lastDayOf(year, month)))}`;
    if (due > end) return dates;
    if (due >= today) dates.push(due);
    month += 1;
    if (month > 12) { month = 1; year += 1; }
  }
}

export type CardInput = { dueDay: number; owed: number; statement?: { amount: number; dueDate: string } | null; monthlySpend: number; payments: Array<{ date: string; amount: number }> };
export function cardPayments(card: CardInput, today: string, days = CASH_OUTLOOK_DAYS) {
  const dates = cardDueDates(card.dueDay, today, cashAddDays(today, days));
  const nextDue = cardDueDates(card.dueDay, today, cashAddDays(today, 62))[0] ?? today;
  const since = cashAddDays(nextDue, -25);
  const paid = card.payments.filter((item) => item.date > since && item.date <= today).reduce((sum, item) => sum + item.amount, 0);
  const owed = Math.max(0, Number(card.owed) || 0);
  const typed = card.statement && card.statement.dueDate === nextDue ? Math.max(0, Number(card.statement.amount) || 0) : null;
  const first = typed !== null ? Math.max(0, typed - paid) : paid > 0 ? 0 : owed;
  const monthly = Math.max(0, Number(card.monthlySpend) || 0);
  const payments = dates.map((date, index) => ({ date, amount: date === nextDue ? first : index <= 1 ? Math.max(owed - first, monthly) : monthly }));
  return { nextDue, next: first, typed, paid, payments };
}

export type BalanceOf = (accountId: string) => number;
export type CardDue = { id: string; name: string; owed: number; dueDay: number | null; monthlySpend: number; due: ReturnType<typeof cardPayments> | null };

export function cardDueData(state: HouseholdState, today: string, balanceOf: BalanceOf): CardDue[] {
  const since = cashAddDays(today, -90);
  return (state.accounts || []).filter((account) => account.type === "credit_card" && !account.closedAt).map((account) => {
    const rows = state.transactions.filter((row) => row.accountId === account.id && row.date <= today);
    const fromTransfers = (state.transfers || []).filter((transfer) => transfer.toAccountId === account.id).map((transfer) => ({ date: transfer.date, amount: Math.abs(Number(transfer.amount) || 0) }));
    const onStatement = rows.filter((row) => Number(row.amount) < 0 && /payment|autopay|thank you/i.test(String(row.payee || ""))).map((row) => ({ date: row.date, amount: -Number(row.amount) }));
    const recent = (list: Array<{ date: string; amount: number }>) => list.filter((item) => item.date > cashAddDays(today, -25)).reduce((sum, item) => sum + item.amount, 0);
    const payments = recent(fromTransfers) >= recent(onStatement) ? fromTransfers : onStatement;
    const monthlySpend = rows.filter((row) => row.date > since && Number(row.amount) > 0 && !row.notSpending).reduce((sum, row) => sum + Number(row.amount), 0) / 3;
    const owed = Math.max(0, balanceOf(account.id));
    const dueDay = Number(account.dueDay) >= 1 && Number(account.dueDay) <= 31 ? Math.round(Number(account.dueDay)) : null;
    const due = dueDay ? cardPayments({ dueDay, owed, statement: account.statement, monthlySpend, payments }, today) : null;
    return { id: account.id, name: account.name, owed, dueDay, monthlySpend, due };
  });
}

export const cashOutlookSettings = (state: HouseholdState) => {
  const saved = state.goals?.cashOutlook || {};
  return { floor: Math.max(0, Number(saved.floor) || 0), everyday: saved.everyday !== false, savings: saved.savings === true };
};

const spentOnLine = (transactions: Transaction[], lineId: string, month: string) => transactions
  .filter((row) => row.date.slice(0, 7) === month)
  .reduce((sum, row) => {
    if (row.splits?.length) return sum + row.splits.filter((split) => split.lineId === lineId).reduce((part, split) => part + Number(split.amount || 0), 0);
    return row.lineId === lineId ? sum + Number(row.amount || 0) : sum;
  }, 0);

const FREQUENCY_MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 };
function nextBillDate(dueDate: string, frequency: string, month: string): string {
  const interval = FREQUENCY_MONTHS[frequency] || 12;
  const shift = (key: string, months: number) => {
    const [year, m, day] = parts(key);
    const at = year * 12 + (m - 1) + months;
    const y = Math.floor(at / 12);
    const mm = (at % 12) + 1;
    return `${y}-${pad(mm)}-${pad(Math.min(day, lastDayOf(y, mm)))}`;
  };
  let cursor = /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : `${month}-01`;
  while (cursor.slice(0, 7) < month) cursor = shift(cursor, interval);
  while (shift(cursor, -interval).slice(0, 7) >= month) cursor = shift(cursor, -interval);
  return cursor;
}

export function cashOutlookData(state: HouseholdState, today: string, balanceOf: BalanceOf) {
  const settings = cashOutlookSettings(state);
  const accounts = (state.accounts || []).filter((account) => !account.closedAt && (account.type === "checking" || account.type === "cash" || (settings.savings && account.type === "savings")));
  if (!accounts.length) return null;
  const accountIds = accounts.map((account) => account.id);
  const month = today.slice(0, 7);
  const dismissed = state.budget.dismissedReminders?.[month] || [];
  const cardIds = (state.accounts || []).filter((account) => account.type === "credit_card").map((account) => account.id);
  const cardTransfers: Array<Partial<Transaction>> = (state.transfers || []).filter((transfer) => accountIds.includes(transfer.fromAccountId) && cardIds.includes(transfer.toAccountId))
    .map((transfer) => ({ accountId: transfer.fromAccountId, date: transfer.date, amount: transfer.amount, payee: "Credit card payment" }));
  const moneyOut: Array<Partial<Transaction>> = [...state.transactions, ...cardTransfers];
  const since = cashAddDays(today, -90);
  const paysCards = settings.everyday && moneyOut.some((row) => accountIds.includes(row.accountId || "") && String(row.date) > since && Number(row.amount) > 0 && CARD_PAYMENT.test(String(row.payee || "")));
  const cards = cardDueData(state, today, balanceOf);
  const datedIds = cards.filter((card) => card.dueDay).map((card) => card.id);
  const allDated = datedIds.length > 0 && cards.every((card) => card.dueDay || !(card.owed > 0 || card.monthlySpend > 0));
  const datedTransfers = new Set((state.transfers || []).filter((transfer) => datedIds.includes(transfer.toAccountId)).map((transfer) => `${transfer.date}|${Math.abs(Number(transfer.amount) || 0)}`));
  const everydayRows = moneyOut.filter((row) => !(datedTransfers.has(`${row.date}|${Math.abs(Number(row.amount) || 0)}`) || (allDated && CARD_PAYMENT.test(String(row.payee || "")))));
  const onCard: string[] = [];
  const bills: CashBill[] = [];
  state.budget.categories.forEach((category) => category.lines.forEach((line) => {
    if (allDated && CARD_PAYMENT.test(line.name || "")) return;
    const lastPaid = state.transactions.filter((row) => row.lineId === line.id && Number(row.amount) > 0).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (lastPaid?.accountId && (datedIds.includes(lastPaid.accountId) || (paysCards && cardIds.includes(lastPaid.accountId)))) {
      if (line.dueDay || line.recurringBill?.enabled) onCard.push(line.id);
      return;
    }
    const recurring = line.recurringBill;
    if (recurring?.enabled && recurring.frequency && recurring.frequency !== "monthly") {
      if (recurring.dueDate) bills.push({ id: line.id, name: line.name, amount: Number(recurring.amount) || 0, nextDue: nextBillDate(recurring.dueDate, recurring.frequency, month) });
      return;
    }
    if (!line.dueDay) return;
    const planned = Number(line.planned || 0);
    const spent = spentOnLine(state.transactions, line.id, month);
    bills.push({ id: line.id, name: line.name, amount: planned, dueDay: Number(line.dueDay), left: Math.max(0, planned - spent), paid: spent >= planned || dismissed.includes(`bill:${line.id}`) });
  }));
  const scheduled = (state.recurringExpenses || []).filter((item) => !onCard.includes(item.lineId) && !(item.accountId && cardIds.includes(item.accountId)) && !(allDated && CARD_PAYMENT.test(item.payee || "")));
  const everyday = settings.everyday ? cashEverydaySpending(everydayRows, accountIds, bills.map((bill) => bill.id), today, scheduled.map((item) => item.payee)) : 0;
  const events = cashComing({ today, accountIds, paychecks: state.paychecks || [], bills, scheduled });
  cards.forEach((card) => (card.due?.payments || []).filter((payment) => payment.amount > 0.5).forEach((payment) => {
    events.push({ date: payment.date <= today ? cashAddDays(today, 1) : payment.date, label: `${card.name} payment`, amount: -payment.amount, kind: "card" });
  }));
  events.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  const startBalance = accounts.reduce((sum, account) => sum + balanceOf(account.id), 0);
  const cardsOwed = cards.filter((card) => !card.dueDay).reduce((sum, card) => sum + card.owed, 0);
  return { settings, accounts, events, cards, everyday, startBalance, cardsOwed, onCard: onCard.length, hasPay: events.some((event) => event.kind === "pay"), outlook: cashOutlook({ today, startBalance, events, everydayPerDay: everyday, floor: settings.floor }) };
}

// The date Home should warn about: the first day under the floor within 30 days, when there is a payday ahead to make the figure meaningful.
export function cashWarning(state: HouseholdState, today: string, balanceOf: BalanceOf): { date: string; floor: number } | null {
  const data = cashOutlookData(state, today, balanceOf);
  const below = data?.outlook.below;
  if (!data || !below || !data.hasPay || below.date > cashAddDays(today, 30)) return null;
  return { date: below.date, floor: data.settings.floor };
}

export const cardReminders = (state: HouseholdState, today: string, balanceOf: BalanceOf) => {
  const dismissed = state.budget.dismissedReminders?.[state.budget.month] || [];
  return cardDueData(state, today, balanceOf)
    .filter((card) => card.due && card.due.next > 0.5 && card.due.nextDue <= cashAddDays(today, 7))
    .map((card) => ({ id: `card:${card.id}:${card.due?.nextDue}`, name: card.name, date: card.due?.nextDue ?? today, amount: card.due?.next ?? 0 }))
    .filter((reminder) => !dismissed.includes(reminder.id));
};

// How many months of spending the money in the bank covers. `months` are the recent months' spending; the budget stands in where little is recorded.
export function emergencyFund(cash: number, months: number[], planned: number): { covers: number; usual: number; fromBudget: boolean; cash: number } | null {
  const spent = months.filter((value) => value > 0);
  const recorded = spent.length < 2 ? 0 : spent.reduce((sum, value) => sum + value, 0) / spent.length;
  const fromBudget = recorded < planned * 0.5;
  const usual = fromBudget ? planned : recorded;
  if (!(usual > 0) || !(cash > 0)) return null;
  return { covers: cash / usual, usual, fromBudget, cash };
}

// ---- Charges that repeat (web: lib/recurring-charges.js) ----
const CADENCES = [
  { key: "monthly" as const, low: 25, high: 36, needs: 3, perYear: 12 },
  { key: "yearly" as const, low: 350, high: 380, needs: 2, perYear: 1 }
];
const NOT_A_CHARGE = /\b(transfer|credit card|card ?payment|crd ?(e?pay|autopay)|autopay payment|payment thank you)\b/i;
const EXACT_ONLY_PAYEE = /zelle|venmo|cash\s?app|paypal|transfer|withdrawal|deposit|payroll|check\s?#|\bpayment\b|\batm\b/i;
const PROCESSOR_PREFIX = /^(sq|tst|sp|pp|paypal|pos|ach|dbt|debit|purchase)\s*[*:\-]\s*/i;
function payeeKey(payee: string): string {
  if (!payee.trim() || EXACT_ONLY_PAYEE.test(payee)) return "";
  const text = payee.toLowerCase().replace(PROCESSOR_PREFIX, "").split(/[*#]/)[0] || "";
  const words = text.split(/[^a-z.]+/).filter((word) => word.replace(/[^a-z]/g, "").length >= 2);
  const first = words[0];
  if (!first) return "";
  const key = (first.includes(".") ? [first] : words.slice(0, 2)).join("").replace(/[^a-z]/g, "");
  return key.length >= 4 ? key : "";
}
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] ?? 0 : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
};
const sameAmount = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.5, b * 0.02);
type Charge = { date: string; amount: number; payee: string };

function priceRise(charges: Charge[], today: string): { from: number; to: number; since: string } | null {
  const latest = charges[charges.length - 1];
  if (!latest) return null;
  let index = charges.length - 1;
  while (index > 0 && sameAmount(charges[index - 1]?.amount ?? 0, latest.amount)) index -= 1;
  if (index < 2) return null;
  const before = charges[index - 1]?.amount ?? 0;
  const since = charges[index]?.date ?? latest.date;
  if (!sameAmount(charges[index - 2]?.amount ?? 0, before) || !(latest.amount > before) || daysBetween(since, today) > 366) return null;
  return { from: before, to: latest.amount, since };
}

export type RepeatingCharge = { nextDate: string; key: string; payee: string; cadence: "monthly" | "yearly"; amount: number; varies: boolean; lastDate: string; count: number; perYear: number; rise: ReturnType<typeof priceRise> };

// When a charge that repeats is due again: a month or a year after the last one (the day clamped to the month's length), moved forward to the
// next future date if the last charge was a while ago. Same as web's repeatingNextDate.
export function repeatingNextDate(lastDate: string, cadenceKey: "monthly" | "yearly", today: string): string {
  const months = cadenceKey === "yearly" ? 12 : 1;
  const [year = 0, month = 1, day = 1] = lastDate.split("-").map(Number);
  let next = lastDate;
  for (let step = 1; step <= 24; step += 1) {
    const target = new Date(Date.UTC(year, month - 1 + months * step, 1));
    const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    next = `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
    if (next > today) return next;
  }
  return next;
}

export function repeatingCharges(transactions: Transaction[], today: string): RepeatingCharge[] {
  const groups = new Map<string, Charge[]>();
  transactions.forEach((row) => {
    const amount = Number(row.amount);
    if (!(amount > 0) || row.notSpending || !row.date || row.date > today || NOT_A_CHARGE.test(String(row.payee || ""))) return;
    const key = payeeKey(String(row.payee || ""));
    if (!key) return;
    const list = groups.get(key) || [];
    list.push({ date: row.date, amount, payee: String(row.payee) });
    groups.set(key, list);
  });
  const found: RepeatingCharge[] = [];
  groups.forEach((rows, key) => {
    rows.sort((a, b) => a.date.localeCompare(b.date));
    const charges = rows.reduce<Charge[]>((list, row) => {
      const last = list[list.length - 1];
      if (last && last.date === row.date) last.amount += row.amount;
      else list.push({ ...row });
      return list;
    }, []);
    const recent = charges.slice(-7);
    const gaps = recent.slice(1).map((charge, index) => daysBetween(recent[index]?.date ?? charge.date, charge.date));
    const cadence = CADENCES.find((item) => charges.length >= item.needs && gaps.length > 0 && gaps.filter((gap) => gap >= item.low && gap <= item.high).length / gaps.length >= 0.75);
    const latest = charges[charges.length - 1];
    if (!cadence || !latest || daysBetween(latest.date, today) > cadence.high * 1.6) return;
    const amounts = recent.map((charge) => charge.amount);
    const middle = median(amounts);
    const varies = amounts.some((amount) => Math.abs(amount - middle) > middle * 0.25);
    const amount = varies ? middle : latest.amount;
    found.push({ key, payee: latest.payee, cadence: cadence.key, amount, varies, lastDate: latest.date, count: charges.length, perYear: amount * cadence.perYear, rise: varies ? null : priceRise(charges, today), nextDate: repeatingNextDate(latest.date, cadence.key, today) });
  });
  return found.sort((a, b) => Number(Boolean(b.rise)) - Number(Boolean(a.rise)) || b.perYear - a.perYear);
}

export type OddCharge = { id: string; kind: "big" | "new" | "rise"; payee: string; amount: number; date: string; usual: number; key: string };

// Charges in the last `days` days worth a second look (web: oddCharges in lib/recurring-charges.js). "big": a payee seen at least four times
// before whose newest charge is 2.5 times its usual (median) amount, $50 or more above it and a quarter above anything it ever charged.
// "new": a monthly charge whose third payment just landed. `reviewed` holds ids marked "That's fine".
export function oddCharges(transactions: Transaction[], today: string, reviewed: string[] = [], days = 14): OddCharge[] {
  const since = new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
  const skip = new Set(reviewed);
  const groups = new Map<string, Charge[]>();
  transactions.forEach((row) => {
    const amount = Number(row.amount);
    if (!(amount > 0) || row.notSpending || !row.date || row.date > today || NOT_A_CHARGE.test(String(row.payee || ""))) return;
    const key = payeeKey(String(row.payee || ""));
    if (!key) return;
    const list = groups.get(key) || [];
    list.push({ date: row.date, amount, payee: String(row.payee) });
    groups.set(key, list);
  });
  const found: OddCharge[] = [];
  groups.forEach((rows, key) => {
    rows.sort((a, b) => a.date.localeCompare(b.date));
    const charges = rows.reduce<Charge[]>((list, row) => {
      const last = list[list.length - 1];
      if (last && last.date === row.date) last.amount += row.amount;
      else list.push({ ...row });
      return list;
    }, []);
    const latest = charges[charges.length - 1];
    if (!latest || latest.date < since) return;
    const id = `${key}:${latest.date}`;
    if (skip.has(id)) return;
    const before = charges.slice(0, -1);
    if (before.length >= 4) {
      const usual = median(before.map((charge) => charge.amount));
      const highest = Math.max(...before.map((charge) => charge.amount));
      if (latest.amount >= usual * 2.5 && latest.amount - usual >= 50 && latest.amount > highest * 1.25) {
        found.push({ id, kind: "big", payee: latest.payee, amount: latest.amount, date: latest.date, usual, key });
        return;
      }
    }
    // A price rise (web: the same rule): a fixed price that held for two charges, then a higher one, on a monthly or yearly rhythm; a jump past three times
    // the old price is left to "big" above.
    if (before.length >= 2) {
      const older = before[before.length - 2]!;
      const prev = before[before.length - 1]!;
      const gapsOk = (cadence: (typeof CADENCES)[number]) => [daysBetween(older.date, prev.date), daysBetween(prev.date, latest.date)].every((gap) => gap >= cadence.low && gap <= cadence.high);
      if (CADENCES.some(gapsOk) && sameAmount(older.amount, prev.amount) && latest.amount > prev.amount && !sameAmount(latest.amount, prev.amount) && latest.amount <= prev.amount * 3) {
        found.push({ id, kind: "rise", payee: latest.payee, amount: latest.amount, date: latest.date, usual: prev.amount, key });
        return;
      }
    }
    const monthly = CADENCES[0] as (typeof CADENCES)[number];
    if (charges.length === monthly.needs) {
      const gaps = charges.slice(1).map((charge, index) => daysBetween(charges[index]?.date ?? charge.date, charge.date));
      if (gaps.every((gap) => gap >= monthly.low && gap <= monthly.high)) found.push({ id, kind: "new", payee: latest.payee, amount: latest.amount, date: latest.date, usual: charges[0]?.amount ?? latest.amount, key });
    }
  });
  return found.sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);
}

// Monthly charges that repeat in the ledger but whose budget line is not set up as a bill (web: billSuggestions in lib/recurring-charges.js): each would set
// the line's due day to the day of month it usually charges. One per line (the largest charge); "not a bill" lines, dismissed payees and payees hidden from the
// repeating list are left out.
export type BillSuggestion = { key: string; payee: string; amount: number; dueDay: number; lineId: string; lineName: string; planned: number };
export function billSuggestions(transactions: Transaction[], lines: Array<{ id: string; name: string; planned?: number; dueDay?: number | null; recurringBill?: { enabled?: boolean } | null; notABill?: boolean }>, today: string, dismissed: string[] = [], hidden: string[] = []): BillSuggestion[] {
  const skip = new Set([...dismissed, ...hidden]);
  const byLine = new Map(lines.map((line) => [line.id, line]));
  const latestLine = new Map<string, string>();
  transactions.filter((row) => row && row.lineId && row.date && row.date <= today && Number(row.amount) > 0)
    .sort((a, b) => a.date.localeCompare(b.date)).forEach((row) => latestLine.set(payeeKey(String(row.payee || "")), row.lineId));
  const best = new Map<string, BillSuggestion>();
  repeatingCharges(transactions, today).filter((item) => item.cadence === "monthly" && !skip.has(item.key)).forEach((item) => {
    const line = byLine.get(latestLine.get(item.key) ?? "");
    if (!line || line.dueDay || line.recurringBill?.enabled || line.notABill) return;
    const suggestion: BillSuggestion = { key: item.key, payee: item.payee, amount: item.amount, dueDay: Math.min(28, Math.max(1, Number(item.lastDate.slice(8, 10)) || 1)), lineId: line.id, lineName: line.name, planned: Number(line.planned || 0) };
    const current = best.get(line.id);
    if (!current || suggestion.amount > current.amount) best.set(line.id, suggestion);
  });
  return [...best.values()].sort((a, b) => b.amount - a.amount);
}

// Bills whose plan is lower than what they cost in each of the last three full months (web: billDrift in lib/recurring-charges.js).
export type BillDrift = { lineId: string; name: string; planned: number; suggested: number; months: number[] };
function driftMonthKeys(today: string): string[] {
  const [year = 0, month = 1] = today.slice(0, 7).split("-").map(Number);
  return [1, 2, 3].map((back) => {
    const index = year * 12 + (month - 1) - back;
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
  });
}
function driftLineAmount(row: Transaction, lineId: string): number {
  if (Array.isArray(row.splits) && row.splits.length) return row.splits.filter((split) => split.lineId === lineId).reduce((sum, split) => sum + (Number(split.amount) || 0), 0);
  return row.lineId === lineId ? Number(row.amount) || 0 : 0;
}
export function billDrift(transactions: Transaction[], lines: Array<{ id: string; name: string; planned?: number; dueDay?: number | null; recurringBill?: { enabled?: boolean } | null; notABill?: boolean }>, today: string, dismissed: string[] = []): BillDrift[] {
  const months = driftMonthKeys(today);
  const skip = new Set(dismissed);
  const found: BillDrift[] = [];
  lines.forEach((line) => {
    const planned = Number(line.planned) || 0;
    if (!(planned > 0) || line.notABill || !(line.dueDay || line.recurringBill?.enabled)) return;
    const totals = months.map((month) => transactions.filter((row) => row && !row.notSpending && String(row.date || "").startsWith(month)).reduce((sum, row) => sum + driftLineAmount(row, line.id), 0));
    if (!totals.every((total) => total >= planned * 1.05 && total >= planned + 2)) return;
    const suggested = Math.round(median(totals));
    if (suggested <= planned || skip.has(`${line.id}:${suggested}`)) return;
    found.push({ lineId: line.id, name: line.name, planned, suggested, months: totals.map((total) => Math.round(total * 100) / 100) });
  });
  return found.sort((a, b) => (b.suggested - b.planned) - (a.suggested - a.planned) || a.name.localeCompare(b.name));
}

// Yearly charges that come round again within `days`, soonest first (web: yearlyAhead).
export type YearlyAhead = { key: string; payee: string; amount: number; nextDate: string; daysAway: number };
export function yearlyAhead(transactions: Transaction[], today: string, hidden: string[] = [], days = 90): YearlyAhead[] {
  const skip = new Set(hidden);
  const limit = new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);
  return repeatingCharges(transactions, today).filter((item) => item.cadence === "yearly" && !skip.has(item.key) && item.nextDate && item.nextDate >= today && item.nextDate <= limit)
    .map((item) => ({ key: item.key, payee: item.payee, amount: item.amount, nextDate: item.nextDate as string, daysAway: daysBetween(today, item.nextDate as string) }))
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate) || b.amount - a.amount);
}

// ---- Documents about to expire (web: lib/expiry.js) ----
export function expiringDocuments<D extends { id: string; name: string; expiryDate?: string | null; status?: string }>(documents: D[] | undefined, today: string) {
  return (documents || [])
    .filter((document) => document.expiryDate && document.status !== "pending")
    .map((document) => ({ id: document.id, name: document.name, expiryDate: String(document.expiryDate).slice(0, 10), days: daysBetween(today, String(document.expiryDate).slice(0, 10)) }))
    .filter((document) => document.days <= 30 && document.days >= -30)
    .sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
}
export const expiryWhen = (days: number) => (days < 0 ? `expired ${-days} day${days === -1 ? "" : "s"} ago` : days === 0 ? "expires today" : `expires in ${days} day${days === 1 ? "" : "s"}`);
