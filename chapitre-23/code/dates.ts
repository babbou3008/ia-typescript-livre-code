import type { MarketDate } from "./types.ts";

// Copied from src/lib/finance/dates.ts of PortfolioLab (monthBounds is added in chapter 24).
const toUtc = (d: MarketDate) => new Date(`${d}T00:00:00Z`);
const fmt = (d: Date): MarketDate => d.toISOString().slice(0, 10);

export function isWeekend(d: MarketDate): boolean {
  const day = toUtc(d).getUTCDay();
  return day === 0 || day === 6;
}

/** Goes back n business days (Monday to Friday). Public holidays are not handled. */
export function subtractBusinessDays(d: MarketDate, n: number): MarketDate {
  const cur = toUtc(d);
  let left = n;
  while (left > 0) {
    cur.setUTCDate(cur.getUTCDate() - 1);
    if (!isWeekend(fmt(cur))) left--;
  }
  return fmt(cur);
}
