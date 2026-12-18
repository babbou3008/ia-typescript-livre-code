import Decimal from "decimal.js";

type Point = { value: Decimal; flow?: Decimal }; // end-of-day value, and the deposit (+) or withdrawal (-) received at the start of the day
const d = (x: Decimal.Value) => new Decimal(x);

// Daily return: r_i = V_i / (V_{i-1} + flow_i) - 1
const returns = (p: Point[]) => p.slice(1).map((x, i) => x.value.div(p[i].value.add(x.flow ?? 0)).sub(1));

// Time-weighted return: product of (1 + r_i), minus 1. Deposits and withdrawals are neutralised.
export const twr = (p: Point[]) => returns(p).reduce((g, r) => g.mul(r.add(1)), d(1)).sub(1);

// Annualised volatility: sample standard deviation of the daily returns x sqrt(252)
export function volatility(p: Point[]): Decimal {
  const r = returns(p);
  const mean = r.reduce((s, x) => s.add(x), d(0)).div(r.length);
  const variance = r.reduce((s, x) => s.add(x.sub(mean).pow(2)), d(0)).div(r.length - 1);
  return variance.sqrt().mul(Decimal.sqrt(252));
}

// Maximum drawdown: largest fall from a previous peak of the flow-free index (negative fraction)
export function maxDrawdown(p: Point[]): Decimal {
  let index = d(1), peak = d(1), worst = d(0);
  for (const r of returns(p)) {
    index = index.mul(r.add(1));
    peak = Decimal.max(peak, index);
    worst = Decimal.min(worst, index.div(peak).sub(1));
  }
  return worst;
}

// Sharpe ratio: (mean daily return x 252 - risk-free rate) / annualised volatility
export function sharpe(p: Point[], riskFree: Decimal.Value = 0): Decimal {
  const r = returns(p);
  return r.reduce((s, x) => s.add(x), d(0)).div(r.length).mul(252).sub(riskFree).div(volatility(p));
}

const pct = (x: Decimal) => x.mul(100).toFixed(2).replace(".", ",") + " %";
const series = (...values: number[]): Point[] => values.map((v) => ({ value: d(v) }));

// 100 -> 110, a deposit of 50, then 160 -> 168: 1.10 x 1.05 - 1 = 15.5 %, whatever the deposit
const withDeposit: Point[] = [{ value: d(100) }, { value: d(110) }, { value: d(168), flow: d(50) }];
console.log("TWR avec apport :", pct(twr(withDeposit)));
console.log("rendement naïf, apport compté comme un gain :", pct(d(168).div(100).sub(1)));

// 100, 120, 96, 110: peak 120, trough 96 -> 96 / 120 - 1 = -20 %
console.log("max drawdown :", pct(maxDrawdown(series(100, 120, 96, 110))));

const s = series(100, 101, 100.5, 102, 103);
console.log("volatilité annualisée :", pct(volatility(s)), "| Sharpe :", sharpe(s).toFixed(2).replace(".", ","));

// A fraction becomes a percentage by x 100, only at display time; keep fractions everywhere else
console.log("0.026 ->", pct(d("0.026")));
