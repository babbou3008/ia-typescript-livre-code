import { chooseEngine, type Engine } from "./engine.ts";
import { agent, type Tool } from "./agent.ts";
import { checkAnswer } from "./answer.ts";
import { jsonQuantities, quantitiesOf, type Quantity } from "./checks.ts";
import { UNTRUSTED_RULE } from "./guard.ts";
import { getWeights } from "./portfolio.ts";
import { searchNotesTool, type NoteHit } from "./rag.ts";
import { indexedNotes } from "./notes-setup.ts";

// The agent of section 25.5 with the engine chosen by ENGINE, REPEAT independent runs; the final answer goes through checkAnswer as in main-agent.ts.
const index = await indexedNotes();
const real = chooseEngine([]);
let calls = 0;
const engine: Engine = async (s, m) => (calls++, real(s, m));
const question = "Quel est le poids de TotalEnergies dans mon portefeuille, et que disent mes notes sur les risques du secteur ?";
let ok = 0, refused = 0, failed = 0;
for (let i = 1; i <= Number(process.env.REPEAT ?? 3); i++) {
  const allowed: Quantity[] = [];
  const foundSources: string[] = [];
  const watch = (t: Tool): Tool => ({ ...t, run: async (args) => { const r = await t.run(args); allowed.push(...jsonQuantities(JSON.stringify(r))); return r; } });
  const tools = {
    get_weights: watch(getWeights),
    search_notes: searchNotesTool(index, (hits: NoteHit[]) => {
      foundSources.push(...hits.map((h) => h.source));
      allowed.push(...hits.flatMap((h) => quantitiesOf(h.extrait)));
    }),
  };
  const before = calls;
  console.log(`\n=== Run ${i}`);
  try {
    const answer = await agent(question, engine, tools, { rules: UNTRUSTED_RULE, log: (line) => console.log(line.length > 160 ? `${line.slice(0, 160)}…` : line) });
    console.log(`Réponse : ${answer}`);
    const problems = checkAnswer(answer, [...quantitiesOf(question), ...allowed], foundSources);
    if (problems.length) { refused++; console.log(`Refusée : ${problems.join(" ; ")}`); } else { ok++; console.log("Contrôle de la réponse : sources et nombres vérifiés"); }
  } catch (e) {
    failed++;
    console.log(`Échec de l'agent : ${(e as Error).message}`);
  }
  console.log(`(${calls - before} appels au modèle)`);
}
console.log(`\nBilan : ${ok} vérifiées, ${refused} refusées par checkAnswer, ${failed} échecs de l'agent, ${calls} appels au modèle`);
