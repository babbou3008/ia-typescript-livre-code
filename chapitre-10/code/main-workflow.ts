import { simulated } from "./engine.ts";
import { runReport } from "./workflow.ts";

const notice = "AVIS D'OPÉRÉ - ACHAT 120 TOTALENERGIES FR0000120271 AU COURS DE 61,42 EUR";
const engines = {
  extractor: simulated(['{"isin":"FR0000120271","quantity":120,"price":"61.42"}']),
  writer: simulated(["Votre ligne de 120 titres, cotée 61,42 €, vaut 7 370,40 €."]),
};
const state = await runReport({ notice }, engines, (line) => console.log("  " + line));
console.log(state.valuation);
console.log(state.comment);
