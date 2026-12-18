import Decimal from "decimal.js";
import type { Instrument, Valuation } from "./types.ts";

// Adapted from src/lib/finance/allocation.ts of PortfolioLab.
export type Weight = { key: string; label: string; value: Decimal; weight: Decimal };

/** Split of the total value (securities + cash) by line and by asset class; weights are fractions. */
export function allocation(valuation: Valuation, cash: Decimal, instruments: Instrument[]) {
  const total = valuation.total.add(cash);
  const w = (v: Decimal) => (total.isZero() ? new Decimal(0) : v.div(total));
  const info = (isin: string) => instruments.find((i) => i.isin === isin);
  const byLine: Weight[] = valuation.lines.map((l) => ({ key: l.isin, label: info(l.isin)?.name ?? l.isin, value: l.value, weight: w(l.value) }));
  if (!cash.isZero()) byLine.push({ key: "CASH", label: "Trésorerie", value: cash, weight: w(cash) });

  const classes = new Map<string, Decimal>();
  for (const l of byLine) {
    const cls = l.key === "CASH" ? "Trésorerie" : info(l.key)?.assetClass ?? "Autre";
    classes.set(cls, (classes.get(cls) ?? new Decimal(0)).add(l.value));
  }
  const byClass: Weight[] = [...classes].map(([cls, value]) => ({ key: cls, label: cls, value, weight: w(value) }));
  const desc = (a: Weight, b: Weight) => b.value.cmp(a.value);
  return { total, byLine: byLine.sort(desc), byClass: byClass.sort(desc) };
}
