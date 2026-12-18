import { chooseEngine } from "./engine.ts";
import { extract } from "./extract.ts";

const avis = "Madame, Monsieur,\nNous avons exécuté votre ordre : ACHAT 120 TOTALENERGIES FR0000120271 au cours de 61,42 EUR.\nCordialement.";
const engine = chooseEngine([
  '{"isin":"FR0000120271","quantity":"120","price":61.42,"evidence":"ACHAT 120 TOTALENERGIES FR0000120271 au cours de 61,42 EUR"}',        // quantity as text
  'Voici : {"isin":"FR0000120271","quantity":130,"price":61.42,"evidence":"ACHAT 120 TOTALENERGIES FR0000120271 au cours de 61,42 EUR"}',         // invented quantity
  '{"isin":"FR0000120271","quantity":120,"price":61.42,"evidence":"ACHAT 120 TOTALENERGIES FR0000120271 au cours de 61,42 EUR"}',                  // correct
]);
console.log(await extract(avis, engine, 3, console.log));
