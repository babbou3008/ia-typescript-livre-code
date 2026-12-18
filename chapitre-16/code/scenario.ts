import { WEEK } from "./facts.ts";
import { comment, type Setup } from "./pipeline.ts";
import { EngineError } from "./resilience.ts";
import type { Step } from "./faults.ts";

// A comment that follows the rules: every figure comes from the data.
export const GOOD = '{"comment":"Au 20/11/2026, le portefeuille vaut 9 747,00 €, en hausse de 2,60 % sur la semaine, soit 1,10 % de mieux que l\'indice."}';
export const down = (status: number): Step => ({ fail: new EngineError(`service en erreur ${status}`, status) });

// Runs one scenario and prints what the pipeline did, line by line.
export async function scenario(title: string, setup: Omit<Setup, "log">) {
  console.log(`\n== ${title}`);
  const retry = { sleep: async () => {}, random: () => 1, ...setup.retry };   // no real waiting between retries
  const r = await comment(WEEK, { ...setup, retry, log: console.log });
  console.log(`  -> origine : ${r.origin}, ${r.attempts} réponse(s) examinée(s)\n     texte : ${r.text}${r.why ? `\n     raison : ${r.why}` : ""}`);
}
