// Home's two budget nudges, ported from the web (lib/shared-logic.js): "N lines still at $0 this month" and "N lines over plan / running ahead".
// Spending per line lives in reportsLogic and the earlier-plan lookup in planningLogic, so both are passed in; types only are imported.
import type { BudgetCategory, HouseholdState } from "./types";

export type SpentIn = (lineId: string, monthKey: string) => number;
export type FillRow = { id: string; name: string; category: string; planned: number; month: string; paidEvery?: boolean };
export type WatchRow = { id: string; name: string; category: string; planned: number; spent: number; over: number; share: number; kind: "over" | "pace" };

const monthBefore = (month: string, back: number) => {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year as number, (monthNumber as number) - 1 - back, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};
const withinFivePercent = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.05;

// A line at 0 whose payments were the same amount (within 5%, at least 25 each) in each of the last `months` months, such as a mortgage.
export function fixedBillLines(categories: BudgetCategory[], spent: SpentIn, month: string, months = 3): FillRow[] {
  const rows: FillRow[] = [];
  (categories || []).forEach((category) => (category.lines || []).forEach((line) => {
    if (Number(line.planned || 0) > 0 || Number(line.rolloverAmount || 0) > 0) return;
    const paid: number[] = [];
    for (let back = 1; back <= months; back += 1) paid.push(spent(line.id, monthBefore(month, back)));
    if (paid.some((amount) => !(amount >= 25))) return;
    if (!withinFivePercent(Math.min(...paid), Math.max(...paid))) return;
    const sorted = [...paid].sort((a, b) => a - b);
    rows.push({ id: line.id, name: line.name, category: category.name, planned: Math.round((sorted[Math.floor(sorted.length / 2)] as number) * 100) / 100, month: monthBefore(month, 1) });
  }));
  return rows.sort((a, b) => b.planned - a.planned);
}

// Lines the current month opened at $0: those an earlier month planned (`earlier`, from planningLogic.linesMissingPlan) plus steady bills,
// minus the ones the person chose to leave at $0. Only for the real current month.
export function planFillRows(state: HouseholdState, currentMonthKey: string, earlier: FillRow[], spent: SpentIn): FillRow[] {
  const month = state.budget.month;
  if (month !== currentMonthKey) return [];
  const seen = new Set(earlier.map((row) => row.id));
  const paid = fixedBillLines(state.budget.categories, spent, month).filter((row) => !seen.has(row.id)).map((row) => ({ ...row, paidEvery: true }));
  const dismissed = state.budget.dismissedReminders?.[month] || [];
  return [...earlier, ...paid].sort((a, b) => b.planned - a.planned).filter((row) => !dismissed.includes(`fill:${row.id}`));
}

// Plans the given lines the same as before (one change, so one Undo).
export function applyFillRows(state: HouseholdState, rows: FillRow[]): HouseholdState {
  if (!rows.length) return state;
  const byId = new Map(rows.map((row) => [row.id, row.planned]));
  const categories = state.budget.categories.map((category) => ({ ...category, lines: category.lines.map((line) => byId.has(line.id) ? { ...line, planned: byId.get(line.id) as number } : line) }));
  return { ...state, budget: { ...state.budget, categories } };
}

// Lines that need a look this month, worst first: over their plan, or (everyday spending) at 80% with under two thirds of the month gone.
// A bill (a due day or a recurring bill) is only flagged once over, since paying a bill in full is the plan.
export function budgetWatchRows(categories: BudgetCategory[], spent: SpentIn, month: string, todayKey: string): WatchRow[] {
  if (String(todayKey || "").slice(0, 7) !== month) return [];
  const [year, monthNumber] = month.split("-").map(Number);
  const daysInMonth = new Date(year as number, monthNumber as number, 0).getDate();
  const dayFraction = Math.min(1, Number(String(todayKey).slice(8, 10)) / daysInMonth);
  const rows: WatchRow[] = [];
  (categories || []).forEach((category) => (category.lines || []).forEach((line) => {
    const planned = Number(line.planned || 0);
    if (!(planned > 0)) return;
    const amount = spent(line.id, month);
    const share = amount / planned;
    const isBill = Boolean(line.dueDay) || Boolean(line.recurringBill && (line.recurringBill as { enabled?: boolean }).enabled);
    if (amount > planned * 1.005 && amount - planned >= 5) rows.push({ id: line.id, name: line.name, category: category.name, planned, spent: amount, over: amount - planned, share, kind: "over" });
    else if (!isBill && share >= 0.8 && dayFraction <= 2 / 3) rows.push({ id: line.id, name: line.name, category: category.name, planned, spent: amount, over: 0, share, kind: "pace" });
  }));
  return rows.sort((a, b) => Number(b.kind === "over") - Number(a.kind === "over") || b.over - a.over || b.share - a.share);
}
