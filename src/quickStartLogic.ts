// Phone ports of the web's smaller "make it easy" helpers: Wealth quick-add, the payslip (401(k)/ESPP) suggestion and contribution editing,
// and the Home "Check what was sorted for you" review. Pure functions over household state; types only are imported from other files.
import type { Account, AccountType, HouseholdState, Paycheck, Transaction } from "./types";

// ---- Wealth quick add ---------------------------------------------------------------------------------------------
export type QuickAdd = { name: string; type: AccountType };

// The four accounts most households start with, minus the ones already there (same tests as the web).
export function wealthQuickAdds(accounts: Account[]): QuickAdd[] {
  const has = (test: (account: Account) => boolean) => (accounts || []).some(test);
  const all: Array<QuickAdd & { missing: boolean }> = [
    { name: "Checking", type: "checking", missing: !has((account) => account.type === "checking") },
    { name: "Savings", type: "savings", missing: !has((account) => account.type === "savings") },
    { name: "401(k)", type: "investment", missing: !has((account) => /401|retire|ira\b/i.test(account.name || "")) },
    { name: "ESPP", type: "investment", missing: !has((account) => /espp|stock plan/i.test(account.name || "")) }
  ];
  return all.filter((item) => item.missing).map(({ name, type }) => ({ name, type }));
}

export function addQuickAccount(state: HouseholdState, quick: QuickAdd, id: string, todayKey: string): HouseholdState {
  const account: Account = { id, name: quick.name, type: quick.type, openingBalance: 0, netWorthAssetId: "", netWorthLiabilityId: "", createdAt: todayKey };
  return { ...state, accounts: [...(state.accounts || []), account] };
}

// ---- Payslip contributions ----------------------------------------------------------------------------------------
const PAYSLIP_ACCOUNT = /401|espp|retire|stock plan/i;
const repeats = (paycheck: Paycheck) => (paycheck.recurrence || "once") !== "once" && (paycheck.recurrence || "") !== "bonus";

// A 401(k) or ESPP account exists but no paycheck feeds it: the accounts waiting, and the paycheck the button would add them to.
export function payslipSuggestion(state: HouseholdState): { waiting: Account[]; target: Paycheck } | null {
  const paychecks = state.paychecks || [];
  const fed = new Set(paychecks.flatMap((paycheck) => (paycheck.contributions || []).map((item) => item.accountId)));
  const waiting = (state.accounts || []).filter((account) => !account.closedAt && account.type === "investment" && PAYSLIP_ACCOUNT.test(account.name || "") && !fed.has(account.id));
  const target = paychecks.find(repeats);
  return waiting.length && target ? { waiting, target } : null;
}

function mapPaycheck(state: HouseholdState, paycheckId: string, change: (paycheck: Paycheck) => Paycheck): HouseholdState {
  return { ...state, paychecks: (state.paychecks || []).map((paycheck) => paycheck.id === paycheckId ? change(paycheck) : paycheck) };
}

export function addContribution(state: HouseholdState, paycheckId: string, accountId: string, id: string, sinceKey: string): HouseholdState {
  return mapPaycheck(state, paycheckId, (paycheck) => ({ ...paycheck, contributions: [...(paycheck.contributions || []), { id, accountId, amount: 0, since: sinceKey }] }));
}

export function updateContribution(state: HouseholdState, paycheckId: string, contributionId: string, patch: { accountId?: string; amount?: number; since?: string }): HouseholdState {
  return mapPaycheck(state, paycheckId, (paycheck) => ({
    ...paycheck,
    contributions: (paycheck.contributions || []).map((item) => item.id !== contributionId ? item : {
      ...item,
      ...(patch.accountId ? { accountId: patch.accountId } : {}),
      ...(patch.amount !== undefined ? { amount: Math.max(0, Number(patch.amount) || 0) } : {}),
      ...(patch.since ? { since: patch.since } : {})
    })
  }));
}

export function removeContribution(state: HouseholdState, paycheckId: string, contributionId: string): HouseholdState {
  return mapPaycheck(state, paycheckId, (paycheck) => ({ ...paycheck, contributions: (paycheck.contributions || []).filter((item) => item.id !== contributionId) }));
}

// ---- "Check what was sorted for you" ------------------------------------------------------------------------------
export const AI_REVIEW_DAYS = 30;
type Reviewable = Transaction & { aiPick?: { lineId?: string; at?: string; confirmed?: boolean } };

// Bank rows nobody could place (no category) and rows the AI placed that nobody has confirmed or changed, from the last 30 days.
export function aiReviewRows(transactions: Transaction[], todayKey: string, daysBack = AI_REVIEW_DAYS): { uncategorized: Array<{ index: number; transaction: Transaction }>; picks: Array<{ index: number; transaction: Transaction }> } {
  const date = new Date(`${todayKey}T12:00:00`);
  date.setDate(date.getDate() - daysBack);
  const from = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const uncategorized: Array<{ index: number; transaction: Transaction }> = [];
  const picks: Array<{ index: number; transaction: Transaction }> = [];
  (transactions || []).forEach((transaction, index) => {
    if (!transaction) return;
    const row = transaction as Reviewable;
    const fromBank = Boolean(row.externalId) || row.memo === "Needs a category";
    const aiPick = row.aiPick;
    if (!row.lineId && !row.notSpending && !(row.splits || []).length && fromBank && String(row.date || "") >= from) uncategorized.push({ index, transaction });
    else if (aiPick && !aiPick.confirmed && row.lineId && row.lineId === aiPick.lineId && String(aiPick.at || row.date || "") >= from) picks.push({ index, transaction });
  });
  return { uncategorized, picks };
}

// The person picked a category for a reviewed row: it is theirs now, so the AI mark and the "Needs a category" memo go.
export function categorizeReviewRow(state: HouseholdState, index: number, lineId: string, snapshot: { categoryName: string; subcategoryName: string }): HouseholdState {
  const row = state.transactions[index] as Reviewable | undefined;
  if (!row || !lineId) return state;
  const { aiPick: _dropped, ...rest } = row;
  const updated: Transaction = { ...rest, lineId, ...snapshot, memo: row.memo === "Needs a category" ? "Categorized by you" : row.memo };
  return { ...state, transactions: state.transactions.map((item, itemIndex) => itemIndex === index ? updated : item) };
}

// "Looks right": the AI's pick is confirmed, which is what teaches the payee (the rule is stored by the caller).
export function confirmAiPicks(state: HouseholdState, indices: number[]): { state: HouseholdState; confirmed: number } {
  const wanted = new Set(indices);
  let confirmed = 0;
  const transactions = state.transactions.map((transaction, index) => {
    const row = transaction as Reviewable;
    if (!wanted.has(index) || !row.aiPick || row.aiPick.confirmed || !row.lineId) return transaction;
    confirmed += 1;
    return { ...row, aiPick: { ...row.aiPick, confirmed: true } } as Transaction;
  });
  return { state: confirmed ? { ...state, transactions } : state, confirmed };
}
