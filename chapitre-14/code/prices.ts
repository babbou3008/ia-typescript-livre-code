// Fictitious closing prices of 20 November 2026. Numbers travel as text (see chapter 7).
export const PRICES: Record<string, { name: string; price: string }> = {
  FR0000120271: { name: "TotalEnergies", price: "61.42" },
  FR0000131104: { name: "BNP Paribas", price: "58.10" },
};

export const ISIN_FORMAT = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
