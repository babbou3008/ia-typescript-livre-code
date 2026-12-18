import Decimal from "decimal.js";
import { z } from "zod";
import type { Price } from "./types.ts";

// Adapted from src/lib/import/pricesCsv.ts of PortfolioLab. Two differences, both on purpose:
// - the close stays a text validated by a pattern (the project goes through z.coerce.number()),
//   so no number ever passes through a binary float on its way to Decimal;
// - a rejected line carries the reason of the rejection (the project keeps only the line).
const Row = z.object({
  isin: z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/, "ISIN mal formé"),
  date: z.iso.date("date invalide"),
  close: z.string().regex(/^(?!0+(\.0+)?$)\d+(\.\d+)?$/, "cours illisible ou nul"), // a positive decimal number
});
export type PriceRow = z.infer<typeof Row>;
export type RejectedLine = { line: number; content: string; reason: string };

/** Reads a CSV "date;isin;close" (no header). Returns the valid rows and the rejected lines. */
export function parsePricesCsv(text: string) {
  const rows: PriceRow[] = [];
  const rejected: RejectedLine[] = [];
  for (const [i, line] of text.trim().split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const [date, isin, close] = line.split(";").map((s) => s.trim());
    const parsed = Row.safeParse({ date, isin, close: close?.replace(",", ".") });
    if (parsed.success) rows.push(parsed.data);
    else rejected.push({ line: i + 1, content: line, reason: parsed.error.issues.map((x) => x.message).join(", ") });
  }
  return { rows, rejected };
}

/** Valid rows as the prices the finance code works with. */
export const toPrices = (rows: PriceRow[]): Price[] =>
  rows.map((r) => ({ isin: r.isin, date: r.date, close: new Decimal(r.close) }));
