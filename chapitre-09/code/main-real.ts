import { chooseEngine, type Engine } from "./engine.ts";
import { answerWithMemory, FactStore, proposeFacts, render, rememberFrom, type Outcome } from "./memory.ts";

// Real-model trial: the extractor and the answering engine are both chosen with ENGINE. In-memory store, no file.
const real = chooseEngine();
let calls = 0;
const timed: Engine = async (system, messages) => {
  calls++;
  const t0 = Date.now();
  const reply = await real(system, messages);
  console.log(`  [appel ${calls} : ${((Date.now() - t0) / 1000).toFixed(1)} s]`);
  return reply;
};
const text = (o: Outcome) => (o.result === "rejected" ? `refusé (${o.reason})` : `${o.result} : ${render(o.fact)}`);

const messages = [
  "Je préfère un rapport trimestriel. Je suis plutôt prudent, et les fonds actions européens m'intéressent.",
  "Je ne veux surtout pas de fonds dynamiques, c'est beaucoup trop risqué pour moi.",
  "Mon IBAN est FR76 3000 6000 0112 3456 7890 189, et je prépare ma retraite dans 15 ans.",
  "Quel temps fera-t-il demain à Lyon ?",
];
const store = new FactStore();
for (const m of messages) {
  console.log(`Message : ${m}`);
  const raw = await proposeFacts(m, timed);
  console.log("  propositions brutes :", JSON.stringify(raw));
  for (const o of await rememberFrom(m, async () => JSON.stringify({ facts: raw }), store)) console.log("  ->", text(o));
}

// The user confirms what is pending, then a new question is answered with the memory in the system prompt.
for (const f of store.pending()) store.confirm(f.id);
console.log("\nFaits actifs :", store.active().map(render));
console.log("Question : Que me conseillez-vous, vu ce que vous savez de moi ?");
console.log("  " + (await answerWithMemory("Que me conseillez-vous, vu ce que vous savez de moi ?", timed, store,
  "Tu es l'assistant de PortfolioLab. Réponds en deux phrases, sans conseil d'investissement personnalisé.")).replace(/\n/g, " / "));
console.log(`\nAppels au modèle : ${calls}`);
