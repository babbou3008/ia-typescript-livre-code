import { extractJson, simulated } from "./engine.ts";

// What a reply cut by the length limit looks like: the text just stops.
const engine = simulated(['{"isin":"FR0000120271","quantity":120,"pri']);
const raw = await engine("Extrais les champs.", [{ role: "user", content: "ACHAT 120 TOTALENERGIES" }]);
console.log("Texte reçu :", raw);

try {
  extractJson(raw);
} catch (e) {
  // The engine returns text only: the stop reason ("max_tokens") is lost,
  // but the validation downstream still notices that something is wrong.
  console.log("Lecture impossible :", (e as Error).name);
}
