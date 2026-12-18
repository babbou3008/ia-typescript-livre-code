import type Decimal from "decimal.js";

// Adapted from src/lib/finance/types.ts of PortfolioLab.
/** Market date, ISO format YYYY-MM-DD. */
export type MarketDate = string;

export type Price = { isin: string; date: MarketDate; close: Decimal };
export type Position = { isin: string; quantity: Decimal };

export type ValuationLine = { isin: string; quantity: Decimal; price: Decimal; value: Decimal; priceDate: MarketDate };
export type Valuation = { date: MarketDate; total: Decimal; lines: ValuationLine[] };

/** Portfolio value at the end of a day, with the flow (deposit > 0, withdrawal < 0) received at the start of that day. */
export type ValuePoint = { date: MarketDate; value: Decimal; flow?: Decimal };

/** Purchase (quantity > 0) or sale (quantity < 0) of an instrument, at a price. */
export type Transaction = { date: MarketDate; isin: string; quantity: Decimal; price: Decimal };
/** Deposit (> 0) or withdrawal (< 0) of cash. */
export type CashFlow = { date: MarketDate; amount: Decimal };
export type Instrument = { isin: string; name: string; assetClass: string };
