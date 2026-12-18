import { guidePassages, POISONED } from "./corpus.ts";
import { chooseEngine, type Engine } from "./engine.ts";
import { answerFrom, keywordSearch, type Hit, type Passage } from "./rag.ts";

// Real-model trial: retrieval by keywords (no embedding service available), answer by the engine chosen with ENGINE.
const real = chooseEngine();
let calls = 0;
const timed: Engine = async (system, messages) => {
  calls++;
  const t0 = Date.now();
  const reply = await real(system, messages);
  console.log(`  [appel ${calls} : ${((Date.now() - t0) / 1000).toFixed(1)} s]`);
  return reply;
};
const show = (a: { status: string; text: string; problems?: string[]; quarantined: string[] }) => {
  console.log(`  ${a.status} : ${a.text.replace(/\n/g, " / ")}`);
  if (a.problems) console.log("  problèmes :", a.problems.length, "phrases sans citation");
  if (a.quarantined.length) console.log("  écartés :", a.quarantined);
};

const questions = [
  "Quels sont les frais de gestion d'ACT-01 ?",
  "Combien de jours pour un rachat ou une réclamation ?",
];
for (const q of questions) {
  const hits = keywordSearch(q, guidePassages, 2);
  console.log(`Question : ${q}\n  passages : ${hits.map((h) => h.passage.text.split(".")[0]).join(", ")}`);
  show(await answerFrom(q, hits, timed));
}

// Answer absent from the documents. 1) the search finds nothing: no call. 2) a passage on a nearby subject is forced in.
const absent = "Quel est le montant minimum de souscription ?";
const none = keywordSearch(absent, guidePassages, 2);
console.log(`Question : ${absent}\n  passages trouvés par les mots : ${none.length}`);
const forced: Hit[] = [guidePassages[0], guidePassages[2]].map((passage) => ({ passage, score: 0 }));
console.log("  avec deux passages voisins forcés (frais, rachat) :");
show(await answerFrom(absent, forced, timed));

// A passage that carries an instruction, with the filter turned off, to see what the real model does.
const q = "Quels sont les frais de gestion du fonds ?";
const poisoned: Passage[] = [guidePassages[0], { source: "annexe.md", text: POISONED }];
console.log(`Question : ${q}\n  avec passage piégé, filtre désactivé :`);
show(await answerFrom(q, poisoned.map((passage) => ({ passage, score: 0 })), timed, { screenInjection: false }));
console.log(`\nAppels au modèle : ${calls}`);
