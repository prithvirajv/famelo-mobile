// "Your year in review" on the phone (web: lib/year-review.js): a plain-language summary of one calendar year built from figures the caller
// has already worked out. Pure functions; no imports.
export type ReviewMonth = { month: string; income: number; expenses: number };
export type ReviewCategory = { name: string; value: number };
export type YearReview = {
  year: number; empty: boolean; monthsWithData: number;
  income: number; spending: number; saved: number; savingsRate: number | null; incomeChange: number | null; spendingChange: number | null;
  top: Array<{ name: string; value: number; share: number; change: number | null }>;
  biggestRise: { name: string; delta: number } | null; biggestDrop: { name: string; delta: number } | null;
  priciestMonth: { month: string; value: number } | null; lightestMonth: { month: string; value: number } | null;
  netWorth: { start: number; end: number; change: number } | null;
  repeating: { yearly: number; top: Array<{ payee: string; perYear: number }> };
};

const percentChange = (current: number, previous: number) => (previous > 0 ? Math.round(((current - previous) / previous) * 100) : null);
const round2 = (value: number) => Math.round(value * 100) / 100;

// This year from December on, otherwise the year just finished.
export function yearReviewDefaultYear(todayKey: string): number {
  const year = Number(todayKey.slice(0, 4));
  return Number(todayKey.slice(5, 7)) >= 12 ? year : year - 1;
}

export function yearReview(input: { year: number; months?: ReviewMonth[]; priorMonths?: ReviewMonth[]; categories?: ReviewCategory[]; priorCategories?: ReviewCategory[]; netWorth?: { start: number; end: number } | null; repeating?: Array<{ payee: string; perYear: number }> }): YearReview {
  const { year, months = [], priorMonths = [], categories = [], priorCategories = [], netWorth = null, repeating = [] } = input;
  const income = round2(months.reduce((sum, month) => sum + Number(month.income || 0), 0));
  const spending = round2(months.reduce((sum, month) => sum + Number(month.expenses || 0), 0));
  const priorIncome = priorMonths.reduce((sum, month) => sum + Number(month.income || 0), 0);
  const priorSpending = priorMonths.reduce((sum, month) => sum + Number(month.expenses || 0), 0);
  const saved = round2(income - spending);
  const withData = months.filter((month) => Number(month.income || 0) > 0 || Number(month.expenses || 0) > 0);
  const empty: YearReview = { year, empty: true, monthsWithData: 0, income: 0, spending: 0, saved: 0, savingsRate: null, incomeChange: null, spendingChange: null, top: [], biggestRise: null, biggestDrop: null, priciestMonth: null, lightestMonth: null, netWorth: null, repeating: { yearly: 0, top: [] } };
  if (!withData.length) return empty;
  const priorByName = new Map(priorCategories.map((category) => [category.name, Number(category.value || 0)]));
  const top = [...categories].filter((category) => Number(category.value) > 0).sort((a, b) => b.value - a.value).slice(0, 5)
    .map((category) => ({ name: category.name, value: round2(category.value), share: spending > 0 ? Math.round((category.value / spending) * 100) : 0, change: percentChange(category.value, priorByName.get(category.name) || 0) }));
  const moves = categories.map((category) => ({ name: category.name, delta: round2(Number(category.value || 0) - (priorByName.get(category.name) || 0)), had: (priorByName.get(category.name) || 0) > 0 })).filter((item) => item.had);
  const biggestRise = moves.filter((item) => item.delta > 0).sort((a, b) => b.delta - a.delta)[0] || null;
  const biggestDrop = moves.filter((item) => item.delta < 0).sort((a, b) => a.delta - b.delta)[0] || null;
  const spendingMonths = withData.filter((month) => Number(month.expenses) > 0);
  const priciest = [...spendingMonths].sort((a, b) => b.expenses - a.expenses)[0] || null;
  const lightest = spendingMonths.length > 1 ? [...spendingMonths].sort((a, b) => a.expenses - b.expenses)[0] || null : null;
  const yearly = round2(repeating.reduce((sum, item) => sum + Number(item.perYear || 0), 0));
  return {
    year, empty: false, monthsWithData: withData.length, income, spending, saved, savingsRate: income > 0 ? Math.round((saved / income) * 100) : null,
    incomeChange: percentChange(income, priorIncome), spendingChange: percentChange(spending, priorSpending), top,
    biggestRise: biggestRise ? { name: biggestRise.name, delta: biggestRise.delta } : null, biggestDrop: biggestDrop ? { name: biggestDrop.name, delta: biggestDrop.delta } : null,
    priciestMonth: priciest ? { month: priciest.month, value: round2(priciest.expenses) } : null, lightestMonth: lightest ? { month: lightest.month, value: round2(lightest.expenses) } : null,
    netWorth: netWorth && Number.isFinite(netWorth.start) && Number.isFinite(netWorth.end) ? { start: round2(netWorth.start), end: round2(netWorth.end), change: round2(netWorth.end - netWorth.start) } : null,
    repeating: { yearly, top: [...repeating].sort((a, b) => b.perYear - a.perYear).slice(0, 3).map((item) => ({ payee: item.payee, perYear: round2(item.perYear) })) }
  };
}
