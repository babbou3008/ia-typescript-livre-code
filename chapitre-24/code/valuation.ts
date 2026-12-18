import Decimal from "decimal.js";
import { isWeekend, subtractBusinessDays } from "./dates.ts";
import type { CashFlow, MarketDate, Position, Price, Transaction, Valuation, ValuePoint } from "./types.ts";

// Merges src/lib/finance/{priceAt,valuation,holdings,history}.ts of PortfolioLab (chapter 23), plus benchmarkSeries (history.ts).

export const MAX_STALE_BUSINESS_DAYS = 5;

/** No usable price: the only error that `portfolioSeries` turns into a skipped day. Any other error goes up. */
export class NoPriceError extends Error {}

/** Price on the date, or the last known price at most 5 business days earlier; otherwise an error. */
export function priceAt(prices: Price[], isin: string, date: MarketDate): Price {
  const oldest = subtractBusinessDays(date, MAX_STALE_BUSINESS_DAYS);
  const candidates = prices
    .filter((p) => p.isin === isin && p.date <= date && p.date >= oldest)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  if (candidates.length === 0) {
    throw new NoPriceError(`Aucun cours pour ${isin} entre ${oldest} et ${date}`);
  }
  return candidates[0];
}

/** Securities only: quantity x close for each line, then the sum. Cash is added elsewhere. */
export function valuePortfolio(positions: Position[], prices: Price[], date: MarketDate): Valuation {
  const lines = positions.map((pos) => {
    const p = priceAt(prices, pos.isin, date);
    return { isin: pos.isin, quantity: pos.quantity, price: p.close, priceDate: p.date, value: pos.quantity.mul(p.close) };
  });
  const total = lines.reduce((sum, l) => sum.add(l.value), new Decimal(0));
  return { date, total, lines };
}

/** Positions held at the end of a date: sum of the transaction quantities up to that date. */
export function positionsAt(transactions: Transaction[], date: MarketDate): Position[] {
  const byIsin = new Map<string, Decimal>();
  for (const t of transactions) {
    if (t.date > date) continue;
    byIsin.set(t.isin, (byIsin.get(t.isin) ?? new Decimal(0)).add(t.quantity));
  }
  return [...byIsin].filter(([, q]) => !q.isZero()).sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([isin, quantity]) => ({ isin, quantity }));
}

/** Cash at the end of a date: deposits - withdrawals - purchases + sales. */
export function cashAt(transactions: Transaction[], flows: CashFlow[], date: MarketDate): Decimal {
  const deposits = flows.filter((f) => f.date <= date).reduce((s, f) => s.add(f.amount), new Decimal(0));
  const spent = transactions.filter((t) => t.date <= date).reduce((s, t) => s.add(t.quantity.mul(t.price)), new Decimal(0));
  return deposits.sub(spent);
}

/** Net amount deposited (deposits - withdrawals) on exactly one date. */
export function flowOn(flows: CashFlow[], date: MarketDate): Decimal {
  return flows.filter((f) => f.date === date).reduce((s, f) => s.add(f.amount), new Decimal(0));
}

/** Daily series of a real portfolio: each business day, value of the securities held + cash, with the day's
 *  deposit or withdrawal (flow) for the TWR. Skips the days without a price for a held line and the days before
 *  the first movement, and stops at the last known price.
 *  Two situations distort the returns without stopping the calculation; they are written to `issues` (when given)
 *  instead of being hidden: a skipped day (the next return then covers two days but counts as one), and a day
 *  valued with the price of an earlier day (a public holiday, or a missing price): its return is zero and counts
 *  as a trading day, which lowers the volatility. */
export function portfolioSeries(transactions: Transaction[], flows: CashFlow[], prices: Price[], from: MarketDate, to: MarketDate, issues: string[] = []): ValuePoint[] {
  if (prices.length === 0) return [];
  const last = prices.reduce((m, p) => (p.date > m ? p.date : m), prices[0].date);
  const end = to < last ? to : last;
  const points: ValuePoint[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${end}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10);
    if (isWeekend(date)) continue;
    try {
      const valuation = valuePortfolio(positionsAt(transactions, date), prices, date);
      const value = valuation.total.add(cashAt(transactions, flows, date));
      if (points.length === 0 && value.isZero()) continue; // nothing before the first movement
      const stale = valuation.lines.filter((l) => l.priceDate < date);
      if (stale.length > 0) issues.push(`${date} : cours du ${stale[0].priceDate} repris pour ${stale[0].isin} (jour férié ou cours manquant) : variation nulle pour cette ligne, mais jour compté comme un jour de bourse`);
      points.push({ date, value, flow: flowOn(flows, date) });
    } catch (error) {
      if (!(error instanceof NoPriceError)) throw error; // a real bug must not be mistaken for a missing price
      if (points.length > 0) issues.push(`${date} : jour sauté, ${error.message}`);
    }
  }
  return points;
}

/** Reference index of the project: a MSCI World ETF quoted in euros. */
export const BENCHMARK = { isin: "IE00B4L5Y983", name: "ETF MSCI World" };

/** Series of a reference index: one point per quoted day, value = close. */
export function benchmarkSeries(prices: Price[], isin: string, from: MarketDate, to: MarketDate): ValuePoint[] {
  return prices.filter((p) => p.isin === isin && p.date >= from && p.date <= to)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((p) => ({ date: p.date, value: p.close }));
}
