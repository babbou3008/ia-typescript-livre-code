import { simulated } from "./engine.ts";
import { agent, type Tool } from "./agent.ts";
import { checkAnswer } from "./answer.ts";
import { jsonQuantities, quantitiesOf, type Quantity } from "./checks.ts";
import { UNTRUSTED_RULE } from "./guard.ts";
import { getWeights } from "./portfolio.ts";
import { searchNotesTool, type NoteHit } from "./rag.ts";
import { indexedNotes } from "./notes-setup.ts";

const index = await indexedNotes();

// Keeps what the tools returned: the answer will be checked against it afterwards. The result of get_weights is
// JSON, so its units come from the names of its keys (jsonQuantities, chapter 24); the passages found by
// search_notes are text, read like the question.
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

const question = "Quel est le poids de TotalEnergies dans mon portefeuille, et que disent mes notes sur les risques du secteur ?";
const engine = simulated([
  '{"type":"tool","name":"get_weights","args":{}}',
  '{"type":"tool","name":"search_notes","args":{"query":"risques du secteur énergie","k":3}}',
  JSON.stringify({ type: "answer", text: "TotalEnergies pèse 57,15 % de votre portefeuille. Vos notes citent comme risques une baisse du prix du pétrole sous 60 dollars, un ralentissement de la demande chinoise et une taxe exceptionnelle sur les profits en Europe [note-demo-energie.md]." }),
]);

const answer = await agent(question, engine, tools, { rules: UNTRUSTED_RULE, log: (line) => console.log(line.length > 140 ? `${line.slice(0, 140)}…` : line) });
console.log(`\nRéponse : ${answer}`);
const problems = checkAnswer(answer, [...quantitiesOf(question), ...allowed], foundSources);
console.log(problems.length ? `Refusée : ${problems.join(" ; ")}` : "Contrôle de la réponse : sources et nombres vérifiés");
