import type { Engine } from "./engine.ts";

// The code computes. Prices are in cents: no rounding surprise.
export type Line = { name: string; quantity: number; priceCents: number };

export const valueCents = (line: Line): number => line.quantity * line.priceCents;

export const euros = (cents: number): string => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

// The model words. The figure is in the request: the model is not asked to compute it.
export async function commentLine(line: Line, engine: Engine): Promise<{ figure: string; comment: string }> {
  const figure = euros(valueCents(line));
  const comment = await engine(
    "Tu rédiges une phrase de commentaire pour un relevé de portefeuille. Utilise exactement le chiffre fourni, sans en calculer d'autre.",
    [{ role: "user", content: `Ligne : ${line.name}, ${line.quantity} titres. Valeur de la ligne : ${figure}.` }],
  );
  return { figure, comment };
}
