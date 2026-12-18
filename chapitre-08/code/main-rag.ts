import { guidePassages } from "./corpus.ts";
import { simulated, type Engine } from "./engine.ts";
import { fakeEmbedder } from "./fake-embedder.ts";
import { answerFrom, indexPassages, vectorSearch } from "./rag.ts";

// Wraps an engine to count calls and keep what it was sent.
let calls = 0;
let lastPrompt = "";
const spy = (inner: Engine): Engine => async (system, messages) => {
  calls++;
  lastPrompt = messages.at(-1)!.content;
  return inner(system, messages);
};
const engine = spy(simulated(["Les frais de gestion sont de 1,2 % par an [1]."]));

const index = await indexPassages(guidePassages, fakeEmbedder);

for (const question of ["Quels sont les frais de gestion d'ACT-01 ?", "Quelle est la météo ?"]) {
  const hits = await vectorSearch(question, index, fakeEmbedder);
  const answer = await answerFrom(question, hits, engine);
  console.log(`Question : ${question}`);
  console.log(`  passages retenus : ${hits.length}, appels au modèle jusqu'ici : ${calls}`);
  console.log(`  ${answer.status} : ${answer.text}`);
  if (calls === 1 && answer.status === "answered") console.log(`\nCe que le modèle a reçu :\n${lastPrompt}\n`);
}
