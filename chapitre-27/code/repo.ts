import Decimal from "decimal.js";
import type { CashFlow, Instrument, Price, Transaction } from "./finance.ts";

// What the tools need, whatever the source (a database in the real project, memory here).
export interface Repo {
  listPortfolios(): Promise<{ id: string; name: string }[]>;
  getTransactions(portfolioId: string): Promise<Transaction[]>;
  getCashFlows(portfolioId: string): Promise<CashFlow[]>;
  getInstruments(): Promise<Instrument[]>;
  getPrices(isins: string[], from: string, to: string): Promise<Price[]>;
}

export const DEMO_PORTFOLIO = "3f1c2a7e-1b2c-4d5e-8f90-123456789abc";
export const OTHER_PORTFOLIO = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d"; // exists elsewhere, not the user's

// Fictional data, THE SAME demonstration portfolio as chapters 23 and 24 (same prices, same deposits): 9 500 EUR
// deposited on 16 Nov 2026 and invested at once (100 TotalEnergies at 60, 50 BNP Paribas at 70), then 1 000 EUR deposited
// on 18 Nov and left as cash. Total on 20 Nov: 10 747 EUR; time-weighted return 2.5091 %; index +1.00 %.
export function demoRepo(portfolioName = "PEA démo"): Repo {
  const d = (x: string) => new Decimal(x);
  const closes: Record<string, string[]> = {
    FR0000120271: ["60.00", "61.20", "59.40", "62.00", "61.42"],
    FR0000131104: ["70.00", "70.70", "69.30", "71.40", "72.10"],
    IE00B4L5Y983: ["100.00", "100.40", "99.90", "101.20", "101.00"],
  };
  const dates = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"];
  const prices = Object.entries(closes).flatMap(([isin, cs]) => cs.map((c, i) => ({ isin, date: dates[i], close: d(c) })));
  return {
    listPortfolios: async () => [{ id: DEMO_PORTFOLIO, name: portfolioName }],
    getTransactions: async () => [
      { date: "2026-11-16", isin: "FR0000120271", quantity: d("100"), price: d("60") },
      { date: "2026-11-16", isin: "FR0000131104", quantity: d("50"), price: d("70") },
    ],
    getCashFlows: async () => [{ date: "2026-11-16", amount: d("9500") }, { date: "2026-11-18", amount: d("1000") }],
    getInstruments: async () => [
      { isin: "FR0000120271", name: "TotalEnergies", assetClass: "Action" },
      { isin: "FR0000131104", name: "BNP Paribas", assetClass: "Action" },
      { isin: "IE00B4L5Y983", name: "ETF MSCI World (indice de référence)", assetClass: "ETF" },
    ],
    getPrices: async (isins, from, to) => prices.filter((p) => isins.includes(p.isin) && p.date >= from && p.date <= to),
  };
}
