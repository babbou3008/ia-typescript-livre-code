import { readFileSync } from "node:fs";
import Decimal from "decimal.js";
import { parsePricesCsv, toPrices } from "./prices-csv.ts";
import type { CashFlow, Instrument, Transaction } from "./types.ts";

export const TTE = "FR0000120271"; // TotalEnergies
export const BNP = "FR0000131104"; // BNP Paribas
export const MSCI = "IE00B4L5Y983"; // reference index (ETF)

// The demonstration PEA: 9,500 EUR deposited on 16/11, 100 TotalEnergies bought at 60 and 50 BNP at 70,
// then 1,000 EUR deposited on 18/11 and left as cash. Same data as the tests of the real project.
export const transactions: Transaction[] = [
  { date: "2026-11-16", isin: TTE, quantity: new Decimal(100), price: new Decimal(60) },
  { date: "2026-11-16", isin: BNP, quantity: new Decimal(50), price: new Decimal(70) },
];
export const flows: CashFlow[] = [
  { date: "2026-11-16", amount: new Decimal(9500) },
  { date: "2026-11-18", amount: new Decimal(1000) },
];

export const instruments: Instrument[] = [
  { isin: TTE, name: "TotalEnergies", assetClass: "Action" },
  { isin: BNP, name: "BNP Paribas", assetClass: "Action" },
];

export const prices = toPrices(parsePricesCsv(readFileSync(new URL("./data/cours-2026-11.csv", import.meta.url), "utf8")).rows);
