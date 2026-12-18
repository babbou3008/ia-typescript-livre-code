// Fictional figures (week of 16 to 20 November 2026). Amounts in cents, rates in basis points: integers, no rounding error.
export type Facts = { startCents: number; endCents: number; performanceBp: number; benchmarkBp: number };

export const WEEK: Facts = { startCents: 950_000, endCents: 974_700, performanceBp: 260, benchmarkBp: 150 };

const eur = (cents: number) =>
  (cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\u202f/g, " ") + " €";
const pct = (bp: number) => (bp / 100).toFixed(2).replace(".", ",") + " %";

// The text the model receives. The gap is computed here: the model must not subtract.
export const sourceText = (f: Facts) =>
  [
    "Portefeuille de démonstration, période du 16/11/2026 au 20/11/2026.",
    `Valeur au 16/11/2026 : ${eur(f.startCents)}.`,
    `Valeur au 20/11/2026 : ${eur(f.endCents)}.`,
    `Performance du portefeuille : ${pct(f.performanceBp)}.`,
    `Performance de l'indice de référence : ${pct(f.benchmarkBp)}.`,
    `Écart avec l'indice : ${pct(f.performanceBp - f.benchmarkBp)}.`,
  ].join("\n");

// The answer of last resort: no model, only the figures. Dull, but always right.
export const safeComment = (f: Facts) =>
  `Au 20/11/2026, le portefeuille vaut ${eur(f.endCents)}. Sur la période, sa performance est de ${pct(f.performanceBp)} ` +
  `contre ${pct(f.benchmarkBp)} pour l'indice.`;
