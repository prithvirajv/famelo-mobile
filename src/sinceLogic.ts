// "Since you last looked" on Home (port of the web card): what arrived after the day of the last "Got it". Bank rows are the ones with an externalId
// (they came from a linked account); shared expenses and automatic tax tags are counted by their own dates.

export type SinceTransaction = { date?: string; amount?: number; externalId?: string; autoTax?: { tags?: string[]; at?: string } };
export type SinceIou = { date?: string; settled?: boolean };
export type SinceItem = { kind: "bank" | "iou" | "tax"; icon: string; text: string };

export function homeSinceItems(
  transactions: SinceTransaction[] | null | undefined,
  ious: SinceIou[] | null | undefined,
  seen: string,
  today: string,
  formatMoney: (value: number) => string = (value) => `$${value.toFixed(2)}`
): SinceItem[] {
  const after = (date: unknown) => { const key = String(date || ""); return key > seen && key <= today; };
  const bank = (transactions || []).filter((row) => row && row.externalId && after(row.date));
  const spent = bank.reduce((sum, row) => sum + (Number(row.amount) > 0 ? Number(row.amount) : 0), 0);
  const shared = (ious || []).filter((iou) => iou && !iou.settled && after(iou.date));
  const tagged = (transactions || []).filter((row) => row && row.autoTax && String(row.autoTax.at || "") > seen);
  const items: SinceItem[] = [];
  if (bank.length) items.push({ kind: "bank", icon: "🏦", text: `${bank.length} new bank transaction${bank.length === 1 ? "" : "s"}${spent ? ` · ${formatMoney(spent)} spent` : ""}` });
  if (shared.length) items.push({ kind: "iou", icon: "💸", text: `${shared.length} shared expense${shared.length === 1 ? "" : "s"} added` });
  if (tagged.length) items.push({ kind: "tax", icon: "🏷️", text: `${tagged.length} charge${tagged.length === 1 ? "" : "s"} tagged for the Tax sheet` });
  return items;
}
