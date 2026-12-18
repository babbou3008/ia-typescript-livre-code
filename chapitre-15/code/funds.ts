import { Decimal } from "decimal.js";

// Fictitious funds. Rates are percentages per year, written as text (see chapter 7).
export const FUNDS: Record<string, { name: string; feePercent: string }> = {
  "ACT-01": { name: "Actions Europe", feePercent: "1.2" },
  "OBL-02": { name: "Obligations Euro", feePercent: "0.6" },
};

// The code computes, the model comments: exact decimal arithmetic.
export function annualFee(amount: string, feePercent: string): string {
  return new Decimal(amount).mul(feePercent).div(100).toFixed(2);
}
