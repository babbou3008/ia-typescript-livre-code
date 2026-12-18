import { simulated } from "./engine.ts";
import { naiveReport } from "./naive.ts";
import { runReport, StepError } from "./workflow.ts";

const notice = "AVIS D'OPÉRÉ - ACHAT D'ENVIRON 120 TOTALENERGIES FR0000120271 AU COURS DE 61,42 EUR";
// The extractor copies the vagueness of the notice into a field that must be a number.
const badExtraction = '{"isin":"FR0000120271","quantity":"environ 120","price":"61.42"}';

console.log("Sans schéma entre les étapes :");
console.log("  " + await naiveReport(notice, simulated([badExtraction]), simulated(["Votre ligne vaut NaN €."])));

console.log("Avec le workflow typé :");
const writer = simulated([]); // no reply planned: if the workflow called it, the simulation would fail
try {
  await runReport({ notice }, { extractor: simulated([badExtraction]), writer }, (line) => console.log("  " + line));
} catch (error) {
  if (!(error instanceof StepError)) throw error;
  console.log("  arrêt :", error.message);
  console.log("  état conservé :", error.state);
}
