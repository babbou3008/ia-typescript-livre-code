import Decimal from "decimal.js";

export type Price = { isin: string; date: string; close: Decimal };
export type Transaction = { date: string; isin: string; quantity: Decimal; price: Decimal };
export type CashFlow = { date: string; amount: Decimal };
export type Instrument = { isin: string; name: string; assetClass: string };
export type ValuePoint = { date: string; value: Decimal; flow: Decimal };

export const BENCHMARK = "IE00B4L5Y983"; // an MSCI World ETF, used as the reference index
const MAX_STALE_DAYS = 7; // a price older than this is "no price", not a silent guess

const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

// Last known close on or before `date`, at most 7 calendar days old; otherwise an error.
export function priceAt(prices: Price[], isin: string, date: string): Price {
  const known = prices.filter((p) => p.isin === isin && p.date <= date && daysBetween(p.date, date) <= MAX_STALE_DAYS);
  if (known.length === 0) throw new Error(`Aucun cours pour ${isin} au ${date}`);
  return known.reduce((a, b) => (a.date >= b.date ? a : b));
}

export function positionsAt(transactions: Transaction[], date: string) {
  const byIsin = new Map<string, Decimal>();
  for (const t of transactions) if (t.date <= date) byIsin.set(t.isin, (byIsin.get(t.isin) ?? new Decimal(0)).add(t.quantity));
  return [...byIsin].filter(([, q]) => !q.isZero()).map(([isin, quantity]) => ({ isin, quantity }));
}

// Deposits minus withdrawals minus purchases (plus sales).
export const cashAt = (transactions: Transaction[], flows: CashFlow[], date: string) =>
  flows.filter((f) => f.date <= date).reduce((s, f) => s.add(f.amount), new Decimal(0))
    .sub(transactions.filter((t) => t.date <= date).reduce((s, t) => s.add(t.quantity.mul(t.price)), new Decimal(0)));

export function valuePortfolio(transactions: Transaction[], prices: Price[], date: string) {
  const lines = positionsAt(transactions, date).map(({ isin, quantity }) => {
    const p = priceAt(prices, isin, date);
    return { isin, quantity, price: p.close, priceDate: p.date, value: quantity.mul(p.close) };
  });
  return { date, lines, total: lines.reduce((s, l) => s.add(l.value), new Decimal(0)) };
}

// One point per trading day (a day with a benchmark close) between two dates.
export function portfolioSeries(transactions: Transaction[], flows: CashFlow[], prices: Price[], from: string, to: string): ValuePoint[] {
  const days = [...new Set(prices.filter((p) => p.isin === BENCHMARK && p.date >= from && p.date <= to).map((p) => p.date))].sort();
  return days.map((date) => ({
    date,
    value: valuePortfolio(transactions, prices, date).total.add(cashAt(transactions, flows, date)),
    flow: flows.filter((f) => f.date === date).reduce((s, f) => s.add(f.amount), new Decimal(0)),
  }));
}

export function benchmarkSeries(prices: Price[], from: string, to: string): ValuePoint[] {
  return prices.filter((p) => p.isin === BENCHMARK && p.date >= from && p.date <= to)
    .sort((a, b) => (a.date < b.date ? -1 : 1)).map((p) => ({ date: p.date, value: p.close, flow: new Decimal(0) }));
}

// Time-weighted return: daily growth factors V_i / (V_{i-1} + flow_i), multiplied, minus 1.
export function twr(points: ValuePoint[]): Decimal {
  if (points.length < 2) throw new Error("Au moins deux valeurs sont nécessaires");
  let growth = new Decimal(1);
  for (let i = 1; i < points.length; i++) growth = growth.mul(points[i].value.div(points[i - 1].value.add(points[i].flow)));
  return growth.sub(1);
}

// Largest fall from a previous peak, as a negative fraction (0 if none), measured on the flow-free index.
export function maxDrawdown(points: ValuePoint[]): Decimal {
  let index = new Decimal(1), peak = index, worst = new Decimal(0);
  for (let i = 1; i < points.length; i++) {
    index = index.mul(points[i].value.div(points[i - 1].value.add(points[i].flow)));
    if (index.gt(peak)) peak = index;
    worst = Decimal.min(worst, index.div(peak).sub(1));
  }
  return worst;
}

export function allocation(lines: { isin: string; value: Decimal }[], cash: Decimal, instruments: Instrument[]) {
  const total = lines.reduce((s, l) => s.add(l.value), cash);
  const name = (isin: string) => instruments.find((i) => i.isin === isin)?.name ?? isin;
  const byLine = lines.map((l) => ({ label: name(l.isin), value: l.value, weight: l.value.div(total) }));
  const byClass = new Map<string, Decimal>();
  for (const l of lines) {
    const cls = instruments.find((i) => i.isin === l.isin)?.assetClass ?? "Autre";
    byClass.set(cls, (byClass.get(cls) ?? new Decimal(0)).add(l.value));
  }
  if (!cash.isZero()) byClass.set("Trésorerie", cash);
  return {
    total,
    byLine: byLine.sort((a, b) => b.value.cmp(a.value)),
    byClass: [...byClass].map(([label, value]) => ({ label, value, weight: value.div(total) })).sort((a, b) => b.value.cmp(a.value)),
  };
}
