// Pure helpers for the global search overlay and the first-run onboarding prompt, mirroring web's
// globalSearchResults / shouldShowOnboarding (app.js). Types only are imported - see the logic-file import rule.
import type { HouseholdState } from "./types";

export type SearchTarget = "budget" | "notes" | "documents" | "decisions" | "calendar" | "screen:recipes" | "screen:sharedExpenses" | "screen:wealth";
export type SearchResult = { type: "Transaction" | "Note" | "Document" | "Decision" | "Budget line" | "Recipe" | "Shared expense" | "Calendar" | "Asset" | "Debt" | "Tag"; title: string; detail: string; target: SearchTarget };

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_RESULTS = 40;

// Documents are passed in separately because they are fetched on demand, not held in household state.
export function globalSearchResults(state: HouseholdState, documents: Array<{ name: string }>, query: string): SearchResult[] {
  const needle = String(query || "").trim().toLowerCase();
  if (needle.length < SEARCH_MIN_LENGTH) return [];
  // Every typed word has to match, in any order, like the website ("pharmacy march", "rent 1850").
  const words = needle.split(/\s+/).filter(Boolean);
  const matches = (...parts: unknown[]) => { const text = parts.map((part) => String(part == null ? "" : part)).join(" ").toLowerCase(); return words.every((word) => text.includes(word)); };
  const results: SearchResult[] = [];

  for (const transaction of [...(state.transactions || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)))) {
    if (matches(transaction.payee, transaction.memo, transaction.categoryName, transaction.subcategoryName, (transaction.tags || []).join(" "), transaction.date, Math.abs(Number(transaction.amount) || 0))) {
      results.push({ type: "Transaction", title: transaction.payee, detail: `${Number(transaction.amount || 0).toFixed(2)} · ${transaction.date}`, target: "budget" });
    }
  }
  for (const note of state.notes?.entries || []) {
    if (note.trashed) continue;
    if (matches(note.title, note.body, (note.checklist || []).map((item) => item.text).join(" "))) {
      results.push({ type: "Note", title: note.title || "Untitled note", detail: (note.body || "").slice(0, 60), target: "notes" });
    }
  }
  for (const document of documents || []) {
    if (matches(document.name)) results.push({ type: "Document", title: document.name, detail: "Document", target: "documents" });
  }
  for (const decision of state.decisions || []) {
    if (matches(decision.title)) {
      results.push({ type: "Decision", title: decision.title, detail: decision.status === "decided" || decision.decidedAt ? "Decided" : "Open", target: "decisions" });
    }
  }
  for (const category of state.budget?.categories || []) {
    for (const line of category.lines || []) if (matches(line.name, category.name)) results.push({ type: "Budget line", title: line.name, detail: `${category.name} · ${Number(line.planned || 0).toFixed(2)} planned`, target: "budget" });
  }
  for (const recipe of state.meals?.recipes || []) {
    if (matches(recipe.name, (recipe.ingredients || []).join(" "))) results.push({ type: "Recipe", title: recipe.name, detail: `${(recipe.ingredients || []).length} ingredients`, target: "screen:recipes" });
  }
  for (const iou of state.ious || []) {
    if (matches(iou.person, iou.reason)) results.push({ type: "Shared expense", title: `${iou.person} · ${Number(iou.amount || 0).toFixed(2)}`, detail: `${iou.reason || "No reason"}${iou.settled ? " · settled" : ""}`, target: "screen:sharedExpenses" });
  }
  for (const event of state.calendar?.events || []) {
    if (matches(event.title, event.location)) results.push({ type: "Calendar", title: event.title, detail: `${event.date || "Recurring"} · ${event.type || "event"}`, target: "calendar" });
  }
  const worth = state.goals?.netWorth;
  for (const asset of worth?.assets || []) if (matches(asset.name)) results.push({ type: "Asset", title: asset.name, detail: Number(asset.value || 0).toFixed(2), target: "screen:wealth" });
  for (const debt of worth?.liabilities || []) if (matches(debt.name)) results.push({ type: "Debt", title: debt.name, detail: Number(debt.value || 0).toFixed(2), target: "screen:wealth" });
  return results.slice(0, SEARCH_MAX_RESULTS);
}

// Only a genuinely fresh household is offered onboarding; state.onboarding.dismissed sticks once set.
export function shouldShowOnboarding(state: HouseholdState): boolean {
  if (state.onboarding?.dismissed) return false;
  return (state.accounts || []).length === 0 && (state.budget?.categories || []).length === 0 && (state.paychecks || []).length === 0;
}

export function dismissOnboarding(state: HouseholdState): HouseholdState {
  return { ...state, onboarding: { dismissed: true } };
}

export type OnboardingStep = { title: string; body: string; target: "wealth" | "budget" | "sharing" | "home"; cta: string };
export const ONBOARDING_STEPS: OnboardingStep[] = [
  { title: "Add an account", body: "Add a bank or credit-card account so balances stay in one place instead of being tracked by hand.", target: "wealth", cta: "Add an account" },
  { title: "Invite your household", body: "Bring in the rest of the household - everyone sees the same budget, calendar and shared expenses.", target: "sharing", cta: "Invite someone" },
  { title: "Set a starting budget", body: "Add a first category or two - you can always add more later. Income comes from your paychecks.", target: "budget", cta: "Start planning" },
  { title: "You're set", body: "That's the basics - explore the rest of FamilyLoop whenever you're ready. ", target: "home", cta: "Go to Home" }
];

// ---- Jump list: pages, commands and accounts (the web's search launcher) -------------------------------------------
// A target is "tab:<id>" for a bottom tab or "screen:<id>" for a screen opened from More; App.tsx maps it to navigation.
export type JumpResult = { type: "Go to" | "Do" | "Account"; title: string; detail: string; target: string };
export const SEARCH_PAGES: Array<{ title: string; words: string; target: string }> = [
  { title: "Home", words: "home today", target: "tab:home" },
  { title: "Budget", words: "budget plan categories ledger transactions activity spending", target: "tab:budget" },
  { title: "Calendar", words: "calendar events chores birthdays", target: "tab:calendar" },
  { title: "Notes", words: "notes lists", target: "tab:notes" },
  { title: "Journal", words: "journal diary", target: "tab:journal" },
  { title: "Plan", words: "plan daily tasks routine", target: "tab:plan" },
  { title: "Documents", words: "documents files folders", target: "tab:documents" },
  { title: "Meals", words: "meals menu groceries", target: "tab:meals" },
  { title: "Bills", words: "bills due cards payment cash outlook", target: "screen:bills" },
  { title: "Paychecks", words: "paychecks income salary pay", target: "screen:paychecks" },
  { title: "Wealth", words: "wealth accounts net worth investments assets", target: "screen:wealth" },
  { title: "Forecast", words: "forecast retire retirement future", target: "screen:forecast" },
  { title: "Reports", words: "reports charts spending", target: "screen:reports" },
  { title: "Decisions", words: "decisions", target: "screen:decisions" },
  { title: "Shared expenses", words: "shared expenses split iou owe", target: "screen:sharedExpenses" },
  { title: "Bank stream", words: "bank stream inbox import", target: "screen:bankStream" },
  { title: "Recipes", words: "recipes cook", target: "screen:recipes" },
  { title: "Sharing", words: "sharing invite members household", target: "screen:sharing" }
];
export const SEARCH_COMMANDS: Array<{ id: string; title: string; words: string; target: string }> = [
  { id: "add-transaction", title: "Add a transaction", words: "add new transaction expense spend purchase", target: "tab:budget" },
  { id: "add-paycheck", title: "Add a paycheck or income", words: "add new paycheck income salary pay", target: "screen:paychecks" },
  { id: "payslip", title: "Put 401(k) or ESPP money from a payslip into an account", words: "401k espp payslip contribution retirement deduction", target: "screen:paychecks" },
  { id: "cards", title: "Card payment dates and the next 45 days of cash", words: "card credit pay due payment cash outlook visa mastercard", target: "screen:bills" },
  { id: "forecast", title: "Net worth forecast", words: "forecast retire retirement future college house", target: "screen:forecast" },
  { id: "invite", title: "Invite someone to the household", words: "invite share member partner family spouse", target: "screen:sharing" }
];
export const SEARCH_SUGGESTED = ["add-transaction", "cards", "forecast", "add-paycheck", "invite"];

// With nothing typed: the suggested commands. Otherwise pages, commands and accounts whose words all match, at most 8.
export function searchJumpResults(query: string, accounts: Array<{ name: string; type?: string }> = []): JumpResult[] {
  const words = String(query || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const command = (item: (typeof SEARCH_COMMANDS)[number]): JumpResult => ({ type: "Do", title: item.title, detail: "Open", target: item.target });
  if (!words.length) return SEARCH_SUGGESTED.map((id) => SEARCH_COMMANDS.find((item) => item.id === id)).filter((item): item is (typeof SEARCH_COMMANDS)[number] => Boolean(item)).map(command);
  const matches = (text: string) => words.every((word) => text.includes(word));
  const pages: JumpResult[] = SEARCH_PAGES.filter((page) => matches(`${page.title} ${page.words}`.toLowerCase())).map((page) => ({ type: "Go to", title: page.title, detail: "Open this page", target: page.target }));
  const commands = SEARCH_COMMANDS.filter((item) => matches(`${item.title} ${item.words}`.toLowerCase())).map(command);
  const accountResults: JumpResult[] = (accounts || []).filter((account) => matches(String(account.name || "").toLowerCase()))
    .map((account) => ({ type: "Account" as const, title: account.name, detail: account.type === "credit_card" ? "Open Bills for its payment date" : "Open Wealth", target: account.type === "credit_card" ? "screen:bills" : "screen:wealth" }));
  return [...pages, ...commands, ...accountResults].slice(0, 8);
}
