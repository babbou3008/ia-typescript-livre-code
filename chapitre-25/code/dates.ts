import type { MarketDate } from "./types.ts";

// Copied from src/lib/finance/dates.ts of PortfolioLab (chapter 23), plus monthBounds.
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

/** Calendar bounds of a month "YYYY-MM": first and last day. */
export function monthBounds(month: string): { from: MarketDate; to: MarketDate } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error(`Mois invalide : ${month}`);
  const [y, m] = month.split("-").map(Number);
  return { from: `${month}-01`, to: fmt(new Date(Date.UTC(y, m, 0))) };
}
