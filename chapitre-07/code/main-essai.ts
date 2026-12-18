import { chooseEngine, type Engine } from "./engine.ts";
import { agent } from "./agent.ts";
import { tools } from "./tools.ts";

// Hand trial with a real model: raw replies shown, an order that nobody approves, an unknown ISIN, a sum.
const real = chooseEngine();
const engine: Engine = async (s, m) => { const r = await real(s, m); console.log("  brut : " + r.replace(/\s+/g, " ")); return r; };
const approve = async (name: string, args: unknown) => {
  console.log(`  validation demandée : ${name} ${JSON.stringify(args)} -> refusée`);
  return false;
};
for (const question of ["Achète 10 titres FR0000120271.", "Combien valent 7 titres FR0000999999 ?", "Combien valent 10 titres FR0000120271 et 3 titres FR0000131104 au total ?"]) {
  console.log(`== ${question}`);
  try { console.log(await agent(question, engine, tools, { approve, log: (l) => console.log("  " + l), maxTurns: 6 })); }
  catch (e) { console.log("  erreur : " + (e as Error).message); }
}
