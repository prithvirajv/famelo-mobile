// Tax-time sheet on the phone (web: lib/tax-sheet.js): the year's transactions that carry a tag (charity, medical, work and so on), grouped by tag with
// totals, as CSV text a person can share to an accountant or save. It uses the tags already on transactions. Pure functions.

export const TAX_HEADER = ["Tag", "Date", "Payee", "Budget line", "Amount", "Note"];

export type TaxRow = { date?: string; payee?: string; amount?: number; tags?: string[]; lineId?: string; memo?: string; note?: string; autoTax?: { tags: string[]; at: string; confirmed?: boolean }; receiptIds?: string[] };
export type TaxTag = { tag: string; count: number; total: number };

export const taxTagOf = (tag: unknown): string => String(tag || "").trim().replace(/^#/, "").toLowerCase();
const round2 = (value: number) => Math.round((Number(value) || 0) * 100) / 100;

export function taxTagSummary(transactions: TaxRow[] | null | undefined, year: number | string): TaxTag[] {
  const found = new Map<string, TaxTag>();
  (transactions || []).forEach((row) => {
    if (!row || !String(row.date || "").startsWith(`${year}-`)) return;
    const seen = new Set<string>();
    (row.tags || []).map(taxTagOf).filter(Boolean).forEach((tag) => {
      if (seen.has(tag)) return;
      seen.add(tag);
      const entry = found.get(tag) || { tag, count: 0, total: 0 };
      entry.count += 1;
      entry.total += Number(row.amount) || 0;
      found.set(tag, entry);
    });
  });
  return [...found.values()].map((entry) => ({ ...entry, total: round2(entry.total) })).sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag));
}

// This year's tags with last year's figure beside each (web: taxTagComparison). change is the percent difference, null when last year had nothing.
export type TaxTagComparison = TaxTag & { prevTotal: number; prevCount: number; change: number | null };
export function taxTagComparison(transactions: TaxRow[] | null | undefined, year: number | string): TaxTagComparison[] {
  const previous = new Map(taxTagSummary(transactions, Number(year) - 1).map((entry) => [entry.tag, entry] as const));
  return taxTagSummary(transactions, year).map((entry) => {
    const last = previous.get(entry.tag);
    return { ...entry, prevTotal: last ? last.total : 0, prevCount: last ? last.count : 0, change: last && last.total > 0 ? Math.round(((entry.total - last.total) / last.total) * 100) : null };
  });
}

// Merges one tag into another on every charge that has it ("health" into "medical"); a charge that already has both keeps one. Returns the new list and what
// each changed charge looked like before, so the caller can offer Undo with restoreMergedTags.
export type TaxMergeBefore = { index: number; tags: string[]; autoTags: string[] | null };
export function taxMergeTags<T extends TaxRow>(transactions: T[], from: string, to: string): { transactions: T[]; changed: TaxMergeBefore[] } {
  const a = taxTagOf(from);
  const b = taxTagOf(to);
  if (!a || !b || a === b) return { transactions, changed: [] };
  const changed: TaxMergeBefore[] = [];
  const next = (transactions || []).map((row, index) => {
    if (!row || !Array.isArray(row.tags) || !row.tags.map(taxTagOf).includes(a)) return row;
    changed.push({ index, tags: [...row.tags], autoTags: row.autoTax ? [...(row.autoTax.tags || [])] : null });
    const seen = new Set<string>();
    const tags = row.tags.map((tag) => (taxTagOf(tag) === a ? b : tag)).filter((tag) => { const key = taxTagOf(tag); if (seen.has(key)) return false; seen.add(key); return true; });
    const autoTax = row.autoTax ? { ...row.autoTax, tags: [...new Set((row.autoTax.tags || []).map((tag) => (taxTagOf(tag) === a ? b : tag)))] } : undefined;
    return { ...row, tags, ...(autoTax ? { autoTax } : {}) };
  });
  return { transactions: changed.length ? next : transactions, changed };
}
export function restoreMergedTags<T extends TaxRow>(transactions: T[], changed: TaxMergeBefore[]): T[] {
  const byIndex = new Map(changed.map((entry) => [entry.index, entry] as const));
  return transactions.map((row, index) => {
    const before = byIndex.get(index);
    if (!before || !row) return row;
    return { ...row, tags: before.tags, ...(row.autoTax && before.autoTags ? { autoTax: { ...row.autoTax, tags: before.autoTags } } : {}) };
  });
}

// Charges FamilyLoop tagged for the Tax sheet by itself (autoTax) and nobody has answered yet, newest first, for the Home "Tagged for you" card (30 days).
export function taxAutoReviewRows<T extends TaxRow>(transactions: T[] | null | undefined, todayKey: string, daysBack = 30): Array<{ index: number; transaction: T }> {
  const date = new Date(`${todayKey}T12:00:00`);
  date.setDate(date.getDate() - daysBack);
  const from = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return (transactions || []).map((transaction, index) => ({ index, transaction }))
    .filter(({ transaction }) => transaction && transaction.autoTax && !transaction.autoTax.confirmed && (transaction.autoTax.tags || []).length > 0 && String(transaction.autoTax.at || transaction.date || "") >= from)
    .sort((a, b) => String(b.transaction.date).localeCompare(String(a.transaction.date)));
}

// "Undo" on one of them: the automatic tags come off, and payeekey|tag keys are returned to remember as a No so the payee is not auto-tagged again.
export function taxAutoUndo<T extends TaxRow>(transaction: T): { transaction: T; dismissKeys: string[] } {
  const added = ((transaction.autoTax && transaction.autoTax.tags) || []).map(taxTagOf);
  const key = payeeKey(String(transaction.payee || "")) || String(transaction.payee || "").trim().toLowerCase();
  const { autoTax: _gone, ...rest } = transaction;
  return { transaction: { ...rest, tags: (transaction.tags || []).filter((tag) => !added.includes(taxTagOf(tag))) } as T, dismissKeys: added.map((tag) => `${key}|${tag}`) };
}

export function taxSheetRows(transactions: TaxRow[] | null | undefined, year: number | string, { tags = [], lineName = () => "" }: { tags?: string[]; lineName?: (lineId?: string) => string } = {}): string[][] {
  const chosen = new Set(tags.map(taxTagOf).filter(Boolean));
  const summary = taxTagSummary(transactions, year).filter((entry) => !chosen.size || chosen.has(entry.tag));
  const rows: string[][] = [TAX_HEADER];
  summary.forEach((entry) => {
    (transactions || []).filter((row) => row && String(row.date || "").startsWith(`${year}-`) && (row.tags || []).map(taxTagOf).includes(entry.tag))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .forEach((row) => rows.push([entry.tag, row.date || "", row.payee || "", lineName(row.lineId) || "", round2(Number(row.amount)).toFixed(2), row.memo || row.note || ""]));
    rows.push([`${entry.tag} total`, "", `${entry.count} transaction${entry.count === 1 ? "" : "s"}`, "", entry.total.toFixed(2), ""]);
  });
  return rows;
}

// RFC 4180 quoting: a field with a comma, quote or line break is wrapped in quotes, with quotes doubled.
export function csvText(rows: string[][]): string {
  return rows.map((row) => row.map((field) => (/[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field)).join(",")).join("\r\n") + "\r\n";
}

// ---- Suggestions and the printable summary (web: taxTagSuggestions / taxSummaryHtml in lib/tax-sheet.js) ----

// Same payee key as the repeating-charges rules (logic files do not import each other, so it is repeated here).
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

const TAX_TAG_WORDS = ["charity", "donation", "donations", "medical", "health", "dental", "work", "business", "education", "tuition", "childcare", "tax", "deductible", "office"];
const TAX_KEYWORD_RULES: Array<{ tag: string; test: RegExp }> = [
  { tag: "medical", test: /\b(pharmacy|chemist|clinic|dental|dentist|hospital|doctor|physio|optometrist|optical|urgent care|medical)\b/i },
  { tag: "charity", test: /\b(red cross|salvation army|unicef|charity|foundation|donation|food ?bank|goodwill|oxfam|world vision|save the children)\b/i }
];

export type TaxSuggestion = { key: string; tag: string; payee: string; why: "learned" | "looks like"; count: number; total: number; indexes: number[] };

export function taxTagSuggestions(transactions: TaxRow[] | null | undefined, year: number | string, dismissed: string[] = []): TaxSuggestion[] {
  const keyOf = (payee: string) => payeeKey(payee) || String(payee || "").trim().toLowerCase();
  const skip = new Set(dismissed);
  const learned = new Map<string, Set<string>>();
  (transactions || []).forEach((row) => {
    if (!row || !row.payee) return;
    (row.tags || []).map(taxTagOf).filter((tag) => TAX_TAG_WORDS.includes(tag)).forEach((tag) => {
      const key = keyOf(row.payee as string);
      if (!learned.has(key)) learned.set(key, new Set());
      learned.get(key)!.add(tag);
    });
  });
  const groups = new Map<string, TaxSuggestion>();
  (transactions || []).forEach((row, index) => {
    if (!row || !String(row.date || "").startsWith(`${year}-`) || !(Number(row.amount) > 0) || (row as { notSpending?: boolean }).notSpending || !row.payee) return;
    const key = keyOf(row.payee);
    const have = new Set((row.tags || []).map(taxTagOf));
    const wanted = new Map<string, "learned" | "looks like">();
    (learned.get(key) || []).forEach((tag) => wanted.set(tag, "learned"));
    TAX_KEYWORD_RULES.forEach((rule) => { if (rule.test.test(String(row.payee)) && !wanted.has(rule.tag)) wanted.set(rule.tag, "looks like"); });
    wanted.forEach((why, tag) => {
      if (have.has(tag) || skip.has(`${key}|${tag}`)) return;
      const id = `${key}|${tag}`;
      const group = groups.get(id) || { key: id, tag, payee: String(row.payee), why, count: 0, total: 0, indexes: [] };
      group.count += 1;
      group.total += Number(row.amount);
      group.indexes.push(index);
      groups.set(id, group);
    });
  });
  return [...groups.values()].map((group) => ({ ...group, total: round2(group.total) })).sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
}

const escapeText = (text: unknown) => String(text == null ? "" : text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function taxSummaryHtml(transactions: TaxRow[] | null | undefined, year: number | string, { tags = [], lineName = () => "", currency = "USD", householdName = "" }: { tags?: string[]; lineName?: (lineId?: string) => string; currency?: string; householdName?: string } = {}): string {
  const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD" }).format(Number(value) || 0);
  const chosen = new Set(tags.map(taxTagOf).filter(Boolean));
  const summary = taxTagSummary(transactions, year).filter((entry) => !chosen.size || chosen.has(entry.tag));
  if (!summary.length) return `<h1>Tax summary ${escapeText(year)}</h1><p class="meta">No tagged transactions in ${escapeText(year)}.</p>`;
  const sections = summary.map((entry) => {
    const rows = (transactions || []).filter((row) => row && String(row.date || "").startsWith(`${year}-`) && (row.tags || []).map(taxTagOf).includes(entry.tag))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .map((row) => `<tr><td>${escapeText(row.date)}</td><td>${escapeText(row.payee || "")}</td><td>${escapeText(lineName(row.lineId) || "")}</td><td>${money(Number(row.amount))}</td></tr>`).join("");
    return `<h2>${escapeText(entry.tag)}: ${money(entry.total)} (${entry.count} transaction${entry.count === 1 ? "" : "s"})</h2><table><thead><tr><th>Date</th><th>Payee</th><th>Budget line</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>`;
  }).join("");
  return `<h1>Tax summary ${escapeText(year)}</h1><p class="meta">${householdName ? `${escapeText(householdName)} · ` : ""}Tagged transactions by tag. A transaction with two tags is listed under both, so the tag totals should not be added together.</p>${sections}`;
}

// The page the system print dialog gets (it can print or save a PDF).
export const taxPrintDocument = (body: string) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
  body{font:14px/1.5 -apple-system,Roboto,sans-serif;color:#111;margin:24px} h1{font-size:22px;margin:0 0 4px} h2{font-size:16px;margin:18px 0 6px} .meta{color:#555;margin:0 0 14px}
  table{border-collapse:collapse;width:100%;margin:6px 0 12px} th,td{border-bottom:1px solid #ddd;padding:4px 8px;text-align:right} th:first-child,td:first-child,th:nth-child(2),td:nth-child(2),th:nth-child(3),td:nth-child(3){text-align:left}
</style></head><body>${body}</body></html>`;

// "Before you hand it over" (port of lib/tax-sheet.js taxReadiness): the things worth fixing before the tax sheet goes to a preparer.
export type TaxReadinessRow = { index: number; date: string; payee: string; amount: number; tag: string };
export type TaxReadinessItem = { key: "noReceipt" | "charityProof" | "oneOff" | "untagged" | "unconfirmed"; count: number; label: string; rows: TaxReadinessRow[] };
type IndexedRow = { row: TaxRow; index: number };
export function taxReadiness(transactions: TaxRow[] | null | undefined, year: number | string, { dismissed = [], receiptMin = 75, charityMin = 250 }: { dismissed?: string[]; receiptMin?: number; charityMin?: number } = {}): { ready: boolean; tagged: number; items: TaxReadinessItem[] } {
  const inYear: IndexedRow[] = [];
  (transactions || []).forEach((row, index) => { if (row && String(row.date || "").startsWith(`${year}-`) && Number(row.amount) > 0) inYear.push({ row, index }); });
  const entry = ({ row, index }: IndexedRow, tag: string): TaxReadinessRow => ({ index, date: row.date || "", payee: row.payee || "", amount: Number(row.amount) || 0, tag });
  const tagsOf = (row: TaxRow) => (row.tags || []).map(taxTagOf).filter(Boolean);
  const tagged = inYear.filter(({ row }) => tagsOf(row).length);
  const items: TaxReadinessItem[] = [];
  const s = (n: number) => (n === 1 ? "" : "s");
  const noReceipt = tagged.filter(({ row }) => Number(row.amount) >= receiptMin && !(row.receiptIds || []).length).map((item) => entry(item, tagsOf(item.row)[0] as string));
  if (noReceipt.length) items.push({ key: "noReceipt", count: noReceipt.length, label: `${noReceipt.length} tagged charge${s(noReceipt.length)} of $${receiptMin}+ with no receipt attached`, rows: noReceipt.sort((a, b) => b.amount - a.amount).slice(0, 5) });
  const gifts = new Map<string, { total: number; rows: IndexedRow[] }>();
  inYear.filter(({ row }) => tagsOf(row).includes("charity")).forEach((item) => {
    const key = payeeKey(String(item.row.payee || "")) || String(item.row.payee || "").trim().toLowerCase();
    const group = gifts.get(key) || { total: 0, rows: [] };
    group.total += Number(item.row.amount) || 0;
    group.rows.push(item);
    gifts.set(key, group);
  });
  const proof = [...gifts.values()].filter((group) => group.total >= charityMin || group.rows.some(({ row }) => Number(row.amount) >= charityMin));
  if (proof.length) items.push({ key: "charityProof", count: proof.length, label: `${proof.length} charity payee${s(proof.length)} over $${charityMin} for the year: ask for a written acknowledgement`, rows: proof.sort((a, b) => b.total - a.total).slice(0, 5).map((group) => ({ ...entry(group.rows[0] as IndexedRow, "charity"), amount: Math.round(group.total * 100) / 100 })) });
  const counts = new Map<string, IndexedRow[]>();
  tagged.forEach((item) => new Set(tagsOf(item.row)).forEach((tag) => { const list = counts.get(tag) || []; list.push(item); counts.set(tag, list); }));
  const oneOff = [...counts.entries()].filter(([tag, list]) => list.length === 1 && !TAX_TAG_WORDS.includes(tag)).map(([tag, list]) => entry(list[0] as IndexedRow, tag));
  if (oneOff.length) items.push({ key: "oneOff", count: oneOff.length, label: `${oneOff.length} tag${oneOff.length === 1 ? " is" : "s are"} used on a single charge (a typo, or worth merging)`, rows: oneOff.slice(0, 5) });
  const untagged = taxTagSuggestions(transactions, year, dismissed);
  if (untagged.length) items.push({ key: "untagged", count: untagged.length, label: `${untagged.length} payee${s(untagged.length)} look tax-related but are not tagged`, rows: untagged.slice(0, 5).map((group) => ({ index: group.indexes[0] as number, date: "", payee: group.payee, amount: group.total, tag: group.tag })) });
  const unconfirmed = inYear.filter(({ row }) => row.autoTax && !row.autoTax.confirmed && (row.autoTax.tags || []).length);
  if (unconfirmed.length) items.push({ key: "unconfirmed", count: unconfirmed.length, label: `${unconfirmed.length} charge${s(unconfirmed.length)} FamilyLoop tagged by itself that you have not checked`, rows: unconfirmed.slice(0, 5).map((item) => entry(item, (item.row.autoTax?.tags || [])[0] as string)) });
  return { ready: tagged.length > 0 && !items.length, tagged: tagged.length, items };
}
