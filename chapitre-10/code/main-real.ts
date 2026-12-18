import { chooseEngine, type Engine } from "./engine.ts";
import { route, runReport, StepError } from "./workflow.ts";

// Real-model trial: one notice after the other (not in parallel). The engine is chosen with ENGINE.
const real = chooseEngine();
let calls = 0;
const timed: Engine = async (system, messages) => {
  calls++;
  const t0 = Date.now();
  const reply = await real(system, messages);
  console.log(`    [appel ${calls} : ${((Date.now() - t0) / 1000).toFixed(1)} s]`);
  return reply;
};

const notices = [
  "AVIS D'OPÉRÉ - ACHAT 120 TOTALENERGIES FR0000120271 AU COURS DE 61,42 EUR",
  "Avis : vente de 35 titres LVMH (ISIN FR0000121014), exécutée à 1 023,50 euros l'unité.",
  "AVIS D'OPÉRÉ - ACHAT TOTALENERGIES FR0000120271 AU COURS DE 61,42 EUR (quantité non précisée)",
  "AVIS D'OPÉRÉ - ACHAT DE 10 TITRES D'UNE VALEUR DONT L'ISIN N'EST PAS INDIQUÉ AU COURS DE 12,00 EUR",
];
for (const notice of notices) {
  console.log(`Avis : ${notice}`);
  try {
    const state = await runReport({ notice }, { extractor: timed, writer: timed }, (line) => console.log("  " + line));
    console.log("  valeur :", state.valuation?.value, "\n  commentaire :", state.comment);
  } catch (e) {
    if (!(e instanceof StepError)) throw e;
    console.log(`  ÉCHEC ${e.message}`);
    console.log("  conservé :", Object.keys(e.state).join(", "));
  }
}

console.log("Routage :");
const handlers = {
  portefeuille: async () => "-> branche portefeuille",
  marche: async () => "-> branche marché",
  autre: async () => "-> hors sujet, demande refusée à la porte",
};
for (const q of ["Quelle est la valeur de ma ligne TotalEnergies ?", "Quel temps fera-t-il demain ?"]) {
  try {
    console.log(`  « ${q} » ${await route(q, timed, handlers)}`);
  } catch (e) {
    console.log(`  « ${q} » erreur : ${(e as Error).message}`);
  }
}
console.log(`\nAppels au modèle : ${calls}`);
