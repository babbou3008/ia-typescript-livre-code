import { simulated } from "./engine.ts";
import { runReport, StepError } from "./workflow.ts";

const notice = "AVIS D'OPÉRÉ - ACHAT 120 TOTALENERGIES FR0000120271 AU COURS DE 61,42 EUR";
let extractorCalls = 0;
const extractor = simulated(['{"isin":"FR0000120271","quantity":120,"price":"61.42"}']);
const countingExtractor: typeof extractor = (system, messages) => {
  extractorCalls++;
  return extractor(system, messages);
};
// A writer that is down: every call fails with a network-style error.
const writerDown = async () => { throw new Error("503 service surchargé"); };

let saved;
try {
  await runReport({ notice }, { extractor: countingExtractor, writer: writerDown }, (line) => console.log("  " + line));
} catch (error) {
  if (!(error instanceof StepError)) throw error;
  console.log("arrêt :", error.message);
  saved = error.state; // what was done is kept
}

console.log("Reprise avec un rédacteur rétabli :");
const writer = simulated(["Votre ligne de 120 titres, cotée 61,42 €, vaut 7 370,40 €."]);
const state = await runReport(saved!, { extractor: countingExtractor, writer }, (line) => console.log("  " + line));
console.log(state.comment);
console.log("appels à l'extracteur :", extractorCalls);
