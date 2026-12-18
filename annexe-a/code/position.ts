export type Position = { isin: string; quantity: number };

// A pure function: same arguments, same result, nothing modified. The easiest kind to test.
export const total = (positions: Position[], prices: Record<string, number>): number =>
  positions.reduce((sum, p) => sum + p.quantity * (prices[p.isin] ?? 0), 0);

// The clock is a parameter ("injection"): a test passes a fixed date instead of the real one.
export const label = (now: () => Date = () => new Date()) => `Valeur au ${now().toISOString().slice(0, 10)}`;
