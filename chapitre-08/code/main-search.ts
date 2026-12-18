import { guidePassages } from "./corpus.ts";
import { fakeEmbedder } from "./fake-embedder.ts";
import { indexPassages, keywordSearch, vectorSearch, type Hit } from "./rag.ts";

const show = (label: string, hits: Hit[]) =>
  console.log(`  ${label}: ${hits.length === 0 ? "(aucun)" : hits.map((h) => `${h.score.toFixed(2)} ${h.passage.text.slice(0, 22)}`).join(" | ")}`);

const index = await indexPassages(guidePassages, fakeEmbedder);

for (const question of ["Quels sont les horaires du support ?", "Combien coûte la détention du fonds ?", "Comment récupérer mon argent ?"]) {
  console.log(question);
  show("mots, sans filtre", keywordSearch(question, guidePassages, 2, false));
  show("mots, avec filtre", keywordSearch(question, guidePassages, 2, true));
  show("vecteurs         ", await vectorSearch(question, index, fakeEmbedder));
}
