import { extractJson, type Engine } from "./engine.ts";

// What NOT to do: no schema between the steps, so a bad value flows through all of them.
export async function naiveReport(notice: string, extractor: Engine, writer: Engine): Promise<string> {
  const trade = extractJson(await extractor("Extrais l'opération en JSON.", [{ role: "user", content: notice }])) as any;
  const value = trade.quantity * Number(trade.price); // "environ 120" * 61.42 is NaN, and nothing complains
  return writer("Rédige une phrase de commentaire.", [{ role: "user", content: `Titre ${trade.isin} ; valeur ${value} €.` }]);
}
