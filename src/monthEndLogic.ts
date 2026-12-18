// Month-end check-in on the phone (web: lib/month-end.js): in the last days of the month, where the month stands and what to fix before it closes.
// Pure functions; Home gathers the budget lines and the count of bank rows that still need a category. The next month opens by itself from this plan.

export const MONTH_END_DAYS = 3; // shown on the last day and the three before it

export function monthEndWindow(todayKey: string): { show: boolean; monthKey: string; daysLeft: number } {
  const [year, month, day] = String(todayKey).split("-").map(Number);
  if (!year || !month || !day) return { show: false, monthKey: "", daysLeft: 0 };
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const daysLeft = last - day;
  return { show: daysLeft >= 0 && daysLeft <= MONTH_END_DAYS, monthKey: `${year}-${String(month).padStart(2, "0")}`, daysLeft };
}

const round2 = (value: number) => Math.round((Number(value) || 0) * 100) / 100;

export type MonthEndLine = { name: string; category?: string; planned: number; spent: number; rolloverEnabled?: boolean; dueDay?: number | null };
type Named = { name: string; amount: number };
export type MonthEndSummary = {
  planned: number; spent: number; left: number;
  over: { count: number; total: number; top: Array<{ name: string; by: number }> };
  carry: { count: number; total: number; top: Named[] };
  unpaid: { count: number; total: number; top: Named[] };
  uncategorized: number; nothingToFix: boolean;
};

export function monthEndSummary({ lines = [], uncategorized = 0 }: { lines?: MonthEndLine[]; uncategorized?: number } = {}): MonthEndSummary {
  const used = lines.filter((line) => Number(line.planned) > 0 || Number(line.spent) > 0);
  const planned = round2(used.reduce((sum, line) => sum + Number(line.planned || 0), 0));
  const spent = round2(used.reduce((sum, line) => sum + Number(line.spent || 0), 0));
  const overLines = used.filter((line) => Number(line.planned) > 0 && Number(line.spent) > Number(line.planned) + 0.005)
    .map((line) => ({ name: line.name, by: round2(line.spent - line.planned) })).sort((a, b) => b.by - a.by);
  const carryLines = used.filter((line) => line.rolloverEnabled && Number(line.planned) > Number(line.spent))
    .map((line) => ({ name: line.name, amount: round2(line.planned - line.spent) })).sort((a, b) => b.amount - a.amount);
  const unpaidLines = used.filter((line) => line.dueDay && Number(line.planned) > 0 && Number(line.spent) < Number(line.planned))
    .map((line) => ({ name: line.name, amount: round2(line.planned - line.spent) })).sort((a, b) => b.amount - a.amount);
  const left = round2(used.reduce((sum, line) => sum + Math.max(0, Number(line.planned || 0) - Number(line.spent || 0)), 0));
  const total = <T,>(list: T[], pick: (item: T) => number) => round2(list.reduce((sum, item) => sum + pick(item), 0));
  return {
    planned, spent, left,
    over: { count: overLines.length, total: total(overLines, (item) => item.by), top: overLines.slice(0, 3) },
    carry: { count: carryLines.length, total: total(carryLines, (item) => item.amount), top: carryLines.slice(0, 3) },
    unpaid: { count: unpaidLines.length, total: total(unpaidLines, (item) => item.amount), top: unpaidLines.slice(0, 3) },
    uncategorized: Math.max(0, Number(uncategorized) || 0),
    nothingToFix: overLines.length === 0 && unpaidLines.length === 0 && !(Number(uncategorized) > 0)
  };
}
