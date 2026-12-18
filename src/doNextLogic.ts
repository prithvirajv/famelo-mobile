// Home's "Do next" and "Get set up" on the phone: a port of the web's lib/do-next.js (the same rules, in the same order) plus the setup steps.
// Nothing here calls an AI. Pure functions over what Home already knows; no value imports from other logic files.
import type { HouseholdState, Transaction } from "./types";

export const AI_REVIEW_DAYS = 30;

// Bank rows still without a category (the AI could not place them), and rows the AI placed that nobody has confirmed. Counts only: the
// phone lists neither, so a "needs a category" item sends the person to Budget, where the ledger is.
export function aiReviewCounts(transactions: Transaction[], todayKey: string, daysBack = AI_REVIEW_DAYS): { uncategorized: number; picks: number } {
  const date = new Date(`${todayKey}T12:00:00`);
  date.setDate(date.getDate() - daysBack);
  const from = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  let uncategorized = 0;
  let picks = 0;
  for (const transaction of transactions || []) {
    if (!transaction) continue;
    const fromBank = Boolean((transaction as Transaction & { externalId?: string }).externalId) || transaction.memo === "Needs a category";
    const aiPick = (transaction as Transaction & { aiPick?: { lineId?: string; at?: string; confirmed?: boolean } }).aiPick;
    const hasSplits = Array.isArray((transaction as Transaction & { splits?: unknown[] }).splits) && ((transaction as Transaction & { splits?: unknown[] }).splits || []).length > 0;
    if (!transaction.lineId && !transaction.notSpending && !hasSplits && fromBank && String(transaction.date || "") >= from) uncategorized += 1;
    else if (aiPick && !aiPick.confirmed && transaction.lineId && transaction.lineId === aiPick.lineId && String(aiPick.at || transaction.date || "") >= from) picks += 1;
  }
  return { uncategorized, picks };
}

export type DoNextAction = { view?: string; dismiss?: string; label: string };
export type DoNextItem = { score: number; key: string; icon: string; title: string; detail: string; action: DoNextAction };
export type DoNextInputs = {
  money?: (value: number) => string;
  cash?: { floor: number; dateLabel: string } | null;
  cards?: Array<{ id: string; name: string; amount: number; dateLabel: string; daysAway?: number }>;
  overdue?: Array<{ view: string; count: number }>;
  expiring?: Array<{ name: string; when: string; expired: boolean }>;
  review?: { uncategorized: number; picks: number } | null;
  goals?: Array<{ name: string; left: number; dateLabel: string; daysAway: number }>;
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// Most urgent first, at most `limit`.
export function doNextList(inputs: DoNextInputs, limit = 3): DoNextItem[] {
  const { cash = null, cards = [], overdue = [], expiring = [], review = null, goals = [], money = (value: number) => String(value) } = inputs || {};
  const items: DoNextItem[] = [];
  if (cash) items.push({ score: 100, key: "cash", icon: "⚠️", title: `Checking may drop below ${money(cash.floor)}`, detail: `On ${cash.dateLabel}. See what is coming and move money in time.`, action: { view: "bills", label: "See what is coming" } });
  cards.forEach((card) => items.push({ score: 90 - Math.min(20, Math.max(0, card.daysAway || 0)), key: `card:${card.id}`, icon: "💳", title: `Pay ${card.name}`, detail: `${money(card.amount)} due ${card.dateLabel}`, action: { dismiss: card.id, label: "I paid it" } }));
  const bills = overdue.find((part) => part.view === "bills");
  const calendar = overdue.find((part) => part.view === "calendar");
  if (bills && bills.count > 0) items.push({ score: 85, key: "bills", icon: "🧾", title: `${plural(bills.count, "bill")} past due`, detail: "Mark each one paid or move its due day.", action: { view: "bills", label: "Open Bills" } });
  if (expiring.length) {
    const first = expiring[0]!;
    items.push({ score: first.expired ? 75 : 60, key: "expiring", icon: "🪪", title: expiring.length === 1 ? `${first.name} ${first.when}` : `${plural(expiring.length, "document")} expiring`, detail: expiring.length === 1 ? "Renew it before it lapses." : `${first.name} ${first.when}, and ${expiring.length - 1} more.`, action: { view: "documents", label: "Open Documents" } });
  }
  if (calendar && calendar.count > 0) items.push({ score: 70, key: "calendar", icon: "📅", title: `${plural(calendar.count, "item")} overdue in Calendar`, detail: "Chores, reminders and birthdays to mark done.", action: { view: "calendar", label: "Open Calendar" } });
  if (review) {
    if (review.uncategorized) items.push({ score: 55, key: "review", icon: "🏷️", title: `${plural(review.uncategorized, "bank transaction")} need${review.uncategorized === 1 ? "s" : ""} a category`, detail: "The AI could not tell. Pick one in Budget and it learns the payee.", action: { view: "budget", label: "Open Budget" } });
  }
  const plan = overdue.find((part) => part.view === "plan");
  if (plan && plan.count > 0) items.push({ score: 45, key: "plan", icon: "📝", title: `${plural(plan.count, "unfinished task")} from earlier days`, detail: "Move them to today or finish them.", action: { view: "plan", label: "Open Plan" } });
  const goal = goals.filter((item) => item.daysAway <= 60).sort((a, b) => a.daysAway - b.daysAway)[0];
  if (goal) items.push({ score: 40, key: "goal", icon: "🎯", title: `${goal.name} needs ${money(goal.left)}`, detail: `Target date ${goal.dateLabel}.`, action: { view: "goals", label: "Open Goals" } });
  return items.sort((a, b) => b.score - a.score).slice(0, limit);
}

export type SetupStep = { done: boolean; title: string; detail: string; view: string; cta: string };

// Four steps the rest of the app depends on, ticked from what is already in the household (same as the web's Get set up).
export function setupSteps(state: HouseholdState): SetupStep[] {
  const planned = state.budget.categories.some((category) => category.lines.some((line) => Number(line.planned || 0) > 0));
  return [
    { done: (state.accounts || []).length > 0, title: "Add your accounts", detail: "Checking, savings, a card, your 401(k) or ESPP.", view: "wealth", cta: "Add accounts" },
    { done: (state.paychecks || []).length > 0, title: "Add your pay", detail: "Type the take-home amount and how often you are paid.", view: "paychecks", cta: "Add pay" },
    { done: (state.transactions || []).length > 0, title: "Bring in transactions", detail: "Link your bank or import a statement.", view: "budget", cta: "Bring them in" },
    { done: planned, title: "Plan your budget", detail: "Give each line the amount you plan to spend.", view: "budget", cta: "Open the budget" }
  ];
}

// The checklist shows until every step is done or the person hides it; hiding is remembered in state.setupChecklist (shared with the web).
export function setupChecklistVisible(state: HouseholdState): { steps: SetupStep[]; done: number; next: SetupStep } | null {
  if (state.setupChecklist?.dismissed) return null;
  const steps = setupSteps(state);
  const done = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done);
  return next ? { steps, done, next } : null;
}
