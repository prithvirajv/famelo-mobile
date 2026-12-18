// Tax-time sheet on the phone (web: lib/tax-sheet.js): the year's transactions that carry a tag (charity, medical, work and so on), grouped by tag with
// totals, as CSV text a person can share to an accountant or save. It uses the tags already on transactions. Pure functions.

export const TAX_HEADER = ["Tag", "Date", "Payee", "Budget line", "Amount", "Note"];

export type TaxRow = { date?: string; payee?: string; amount?: number; tags?: string[]; lineId?: string; memo?: string; note?: string };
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
