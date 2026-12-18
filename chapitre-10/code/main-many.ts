import { simulated } from "./engine.ts";
import { runMany } from "./workflow.ts";

const notices = [
  "ACHAT 120 TOTALENERGIES FR0000120271 AU COURS DE 61,42 EUR",
  "ACHAT 30 SANOFI FR0000120578 AU COURS DE 88,05 EUR",
  "ACHAT 50 AIR LIQUIDE FR0000120073 AU COURS DE 172,40 EUR",
];
// One simulation per notice: with a single shared script, the order of the replies would be uncertain.
const scripts = [
  { extract: '{"isin":"FR0000120271","quantity":120,"price":"61.42"}', write: "Ligne de 120 titres à 61,42 € : 7 370,40 €." },
  { extract: '{"isin":"FR0000120578","quantity":-30,"price":"88.05"}', write: "(jamais appelé)" },
  { extract: '{"isin":"FR0000120073","quantity":50,"price":"172.40"}', write: "Ligne de 50 titres à 172,40 € : 8 620,00 €." },
];
const { done, failed } = await runMany(notices, (i) => ({
  extractor: simulated([scripts[i].extract]),
  writer: simulated([scripts[i].write]),
}));
console.log("réussis :", done.map((s) => s.comment));
console.log("échoués :", failed);
