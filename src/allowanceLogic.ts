// Chore allowance on the phone (web: lib/allowance.js): a chore can carry a `reward` each assignee earns per completion; this adds it up per
// person since they were last paid (state.calendar.allowancePaid[key] = the day they were paid). Pure functions; types only are imported.
import type { Chore, HouseholdState } from "./types";

export type AllowanceChore = Chore;
export type AllowancePerson = { key: string; name: string; earned: number; count: number; since: string; items: Array<{ title: string; count: number; amount: number }> };

export function allowanceInUse(chores: AllowanceChore[]): boolean {
  return (chores || []).some((chore) => Number(chore.reward) > 0);
}

export function allowanceOwed(chores: AllowanceChore[], paidThrough: Record<string, string>, todayKey: string): AllowancePerson[] {
  const people = new Map<string, AllowancePerson & { itemMap: Map<string, { title: string; count: number; amount: number }> }>();
  (chores || []).forEach((chore, choreIndex) => {
    const reward = Math.max(0, Number(chore.reward) || 0);
    if (!(reward > 0)) return;
    Object.entries(chore.completedBy || {}).forEach(([date, keys]) => {
      if (date > todayKey) return;
      (keys || []).forEach((key) => {
        const assignee = (chore.assignees || []).find((item) => item.key === key);
        if (!assignee) return;
        const paid = (paidThrough || {})[key] || "";
        if (paid && date <= paid) return;
        const person = people.get(key) || { key, name: assignee.name || key, earned: 0, count: 0, since: paid, items: [], itemMap: new Map() };
        person.earned += reward;
        person.count += 1;
        const itemKey = chore.id || String(choreIndex);
        const item = person.itemMap.get(itemKey) || { title: chore.title, count: 0, amount: 0 };
        item.count += 1;
        item.amount += reward;
        person.itemMap.set(itemKey, item);
        people.set(key, person);
      });
    });
  });
  return [...people.values()].map(({ itemMap, ...person }) => ({ ...person, earned: Math.round(person.earned * 100) / 100, items: [...itemMap.values()].sort((a, b) => b.amount - a.amount) }))
    .sort((a, b) => b.earned - a.earned);
}

// Paying someone moves their "paid through" day to today and adds an activity line; `previous` lets the caller undo it.
export function markAllowancePaid(state: HouseholdState, key: string, name: string, amountText: string, todayKey: string): HouseholdState {
  const calendar = state.calendar;
  return { ...state, calendar: { ...calendar, allowancePaid: { ...(calendar.allowancePaid || {}), [key]: todayKey } }, household: { ...state.household, activity: [`Paid ${name} ${amountText} allowance`, ...(state.household.activity || [])] } };
}
