import Decimal from "decimal.js";
import type { ValuePoint } from "./types.ts";

// Merges src/lib/finance/{twr,risk,sharpe}.ts of PortfolioLab.

export const TRADING_DAYS = 252;
/** Below this number of daily values, annualizing (x 252, x sqrt(252)) has no statistical meaning. The threshold is a
 *  choice of the book, not a standard: it only has to be explicit. */
export const MIN_POINTS_TO_ANNUALIZE = 20;

/** Time-weighted return. Each point carries the end-of-day value and the flow received at the start of the day:
 *  r_i = V_i / (V_{i-1} + flow_i) - 1, and the return is the product of the (1 + r_i), minus 1. */
export function twr(points: ValuePoint[]): Decimal {
  if (points.length < 2) throw new Error("Au moins deux valeurs sont nécessaires");
  let growth = new Decimal(1);
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1].value.add(points[i].flow ?? 0);
    if (start.isZero()) throw new Error(`Valeur de début nulle au ${points[i].date}`);
    growth = growth.mul(points[i].value.div(start));
  }
  return growth.sub(1);
}

/** Daily returns, flows excluded. */
export function dailyReturns(points: ValuePoint[]): Decimal[] {
  const r: Decimal[] = [];
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1].value.add(points[i].flow ?? 0);
    r.push(points[i].value.div(start).sub(1));
  }
  return r;
}

/** Annualized volatility: sample standard deviation of the daily returns x sqrt(252). */
export function volatility(points: ValuePoint[]): Decimal {
  const r = dailyReturns(points);
  if (r.length < 2) throw new Error("Au moins trois valeurs sont nécessaires");
  const mean = r.reduce((s, x) => s.add(x), new Decimal(0)).div(r.length);
  const variance = r.reduce((s, x) => s.add(x.sub(mean).pow(2)), new Decimal(0)).div(r.length - 1);
  return variance.sqrt().mul(Decimal.sqrt(TRADING_DAYS));
}

/** Performance index (base 100): the value a portfolio without deposits or withdrawals would have.
 *  index_0 = base; index_i = index_{i-1} x (1 + r_i), r_i without the flow. */
export function performanceIndex(points: ValuePoint[], base: Decimal.Value = 100): ValuePoint[] {
  if (points.length === 0) return [];
  const r = dailyReturns(points);
  const out: ValuePoint[] = [{ date: points[0].date, value: new Decimal(base) }];
  r.forEach((x, i) => out.push({ date: points[i + 1].date, value: out[i].value.mul(x.add(1)) }));
  return out;
}

/** Largest drop from a peak, as a negative fraction (0 if there is no drop).
 *  Measured on the performance index: a deposit does not erase a drop, a withdrawal does not create one. */
export function maxDrawdown(points: ValuePoint[]): Decimal {
  if (points.length === 0) throw new Error("Série vide");
  const index = performanceIndex(points);
  let peak = index[0].value;
  let worst = new Decimal(0);
  for (const p of index) {
    if (p.value.gt(peak)) peak = p.value;
    const dd = p.value.div(peak).sub(1);
    if (dd.lt(worst)) worst = dd;
  }
  return worst;
}

/** Sharpe ratio: (annualized return - risk-free rate) / annualized volatility.
 *  The annualized return is the arithmetic mean of the daily returns x 252. */
export function sharpe(points: ValuePoint[], riskFreeRate: Decimal.Value = 0): Decimal {
  const vol = volatility(points);
  if (vol.isZero()) throw new Error("Volatilité nulle : ratio de Sharpe non défini");
  const r = dailyReturns(points);
  const annualReturn = r.reduce((s, x) => s.add(x), new Decimal(0)).div(r.length).mul(TRADING_DAYS);
  return annualReturn.sub(riskFreeRate).div(vol);
}

export type PerformanceSummary = {
  from: string; to: string; days: number;
  startValue: Decimal; endValue: Decimal;
  twr: Decimal; maxDrawdown: Decimal;
  /** null when the series is too short (fewer than three values) or flat. */
  volatility: Decimal | null; sharpe: Decimal | null;
  /** true when the series has fewer than MIN_POINTS_TO_ANNUALIZE values: volatility and Sharpe are then computed
   *  but must not be presented as measures (a display must say so, see the report of chapter 24). */
  shortPeriod: boolean;
};

/** Performance and risk summary of a daily series (at least two points). */
export function performanceSummary(points: ValuePoint[], riskFreeRate: Decimal.Value = 0): PerformanceSummary {
  if (points.length < 2) throw new Error("Au moins deux valeurs sont nécessaires");
  const vol = points.length >= 3 ? volatility(points) : null;
  return {
    from: points[0].date, to: points[points.length - 1].date, days: points.length,
    startValue: points[0].value, endValue: points[points.length - 1].value,
    twr: twr(points), maxDrawdown: maxDrawdown(points),
    volatility: vol,
    sharpe: vol && !vol.isZero() ? sharpe(points, riskFreeRate) : null,
    shortPeriod: points.length < MIN_POINTS_TO_ANNUALIZE,
  };
}
