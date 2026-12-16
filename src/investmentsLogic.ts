// A read-only picture of the household's investments for the phone: total, each account with its holdings and gain, and the biggest positions.
// Same holdings the Wealth screen edits (stocks, funds and retirement accounts); the web Investments page adds target mixes on top of this.
import type { WealthAsset } from "./types";

// Small copies of the Wealth rules (wealthLogic.ts) so this file stands alone, as the other logic files do.
const isHolding = (assetClass?: string) => assetClass === "stock" || assetClass === "retirement";
function assetValue(item: WealthAsset): number {
  if (isHolding(item.assetClass) && Number(item.shares || 0) > 0) return Math.max(0, Number(item.shares || 0)) * Math.max(0, Number(item.price || 0));
  return Math.max(0, Number(item.value || 0));
}
function holdingGainLoss(item: WealthAsset) {
  const shares = Number(item.shares || 0); const price = Number(item.price || 0); const cost = Number(item.costBasis || 0);
  const hasCostBasis = cost > 0;
  return { amount: hasCostBasis ? (price - cost) * shares : 0, percent: hasCostBasis ? ((price - cost) / cost) * 100 : 0, hasCostBasis };
}
function groupGainLoss(items: WealthAsset[]) {
  const priced = items.filter((item) => Number(item.costBasis || 0) > 0);
  if (!priced.length) return { amount: 0, percent: 0, hasCostBasis: false };
  const amount = priced.reduce((sum, item) => sum + holdingGainLoss(item).amount, 0);
  const costTotal = priced.reduce((sum, item) => sum + Number(item.costBasis || 0) * Number(item.shares || 0), 0);
  return { amount, percent: costTotal > 0 ? (amount / costTotal) * 100 : 0, hasCostBasis: true };
}
function groupStockHoldings(assets: WealthAsset[]) {
  const groups: Array<{ groupId: string; groupName: string; items: WealthAsset[] }> = [];
  const byKey = new Map<string, (typeof groups)[number]>();
  assets.filter((item) => isHolding(item.assetClass)).forEach((item) => {
    const key = item.groupId || item.id || item.name;
    let group = byKey.get(key);
    if (!group) { group = { groupId: key, groupName: item.groupName || item.name, items: [] }; byKey.set(key, group); groups.push(group); }
    group.items.push(item);
  });
  return groups;
}

export type InvestmentRow = { id: string; label: string; name: string; shares: number; price: number; value: number; share: number; gainPercent: number | null };
export type InvestmentAccount = { groupId: string; name: string; value: number; share: number; gain: { amount: number; percent: number } | null; rows: InvestmentRow[] };
export type InvestmentsSummary = { total: number; accounts: InvestmentAccount[]; positions: InvestmentRow[]; holdingCount: number };

export function investmentsSummary(assets: WealthAsset[] | undefined): InvestmentsSummary {
  const groups = groupStockHoldings(assets || []);
  const accounts = groups.map((group) => {
    const rows = group.items.map((item, index) => {
      const value = assetValue(item);
      const gain = holdingGainLoss(item);
      return { id: item.id || `${group.groupId}-${index}`, label: item.symbol ? item.symbol.toUpperCase() : item.name || "Holding", name: item.name, shares: Number(item.shares || 0), price: Number(item.price || 0), value, share: 0, gainPercent: gain.hasCostBasis ? gain.percent : null };
    }).sort((a, b) => b.value - a.value);
    const gain = groupGainLoss(group.items);
    return { groupId: group.groupId, name: group.groupName, value: rows.reduce((sum, row) => sum + row.value, 0), share: 0, gain: gain.hasCostBasis ? { amount: gain.amount, percent: gain.percent } : null, rows };
  }).filter((account) => account.rows.length).sort((a, b) => b.value - a.value);
  const total = accounts.reduce((sum, account) => sum + account.value, 0);
  accounts.forEach((account) => { account.share = total > 0 ? account.value / total : 0; account.rows.forEach((row) => { row.share = total > 0 ? row.value / total : 0; }); });
  // The same symbol held in several accounts counts as one position.
  const bySymbol = new Map<string, InvestmentRow>();
  accounts.forEach((account) => account.rows.forEach((row) => {
    const existing = bySymbol.get(row.label);
    if (existing) { existing.value += row.value; existing.shares += row.shares; existing.share += row.share; } else bySymbol.set(row.label, { ...row });
  }));
  const positions = [...bySymbol.values()].sort((a, b) => b.value - a.value);
  return { total, accounts, positions, holdingCount: accounts.reduce((sum, account) => sum + account.rows.length, 0) };
}
