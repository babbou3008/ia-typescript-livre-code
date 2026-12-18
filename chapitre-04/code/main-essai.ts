// Hand trial with a real model: harder notices, raw replies shown.
import { chooseEngine, type Engine } from "./engine.ts";
import { extract } from "./extract.ts";

const notices: Record<string, string> = {
  "milliers (espace insécable)": "Avis d'opéré : VENTE 1 200 AIR LIQUIDE FR0000120073 au cours de 1 234,50 EUR.",
  "deux ordres": "Nous avons exécuté deux ordres : ACHAT 50 AXA FR0000120628 au cours de 33,10 EUR, puis VENTE 20 SANOFI FR0000120578 au cours de 91,80 EUR.",
  "ISIN absent": "Nous avons exécuté votre ordre : ACHAT 120 TOTALENERGIES au cours de 61,42 EUR.",
};
const real = chooseEngine();
const engine: Engine = async (s, m) => { const r = await real(s, m); console.log("  réponse brute : " + r.replace(/\s+/g, " ")); return r; };
for (const [name, text] of Object.entries(notices)) {
  console.log(`== ${name}`);
  try { console.log(await extract(text, engine, 3, (m) => console.log("  " + m))); }
  catch (e) { console.log("  erreur : " + (e as Error).message); }
}
