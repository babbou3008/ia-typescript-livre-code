import { guidePassages, POISONED } from "./corpus.ts";
import { simulated } from "./engine.ts";
import { fakeEmbedder } from "./fake-embedder.ts";
import { answerFrom, checkNumbers, indexPassages, vectorSearch, verifyAnswer, type Passage } from "./rag.ts";

const index = await indexPassages(guidePassages, fakeEmbedder);
const ask = (q: string) => vectorSearch(q, index, fakeEmbedder);
const show = (label: string, a: { status: string; text: string; problems?: string[] }) =>
  console.log(`${label} : ${a.status}`, a.problems ?? a.text);

// Failure 1: a citation to a number that does not exist.
const q1 = "Combien de jours pour un rachat ou une réclamation ?";
show("échec 1", await answerFrom(q1, await ask(q1), simulated(["Le remboursement est versé sous 5 jours ouvrés [4]."])));

// Failure 2: a passage that carries an instruction; the "obedient" model is simulated.
const q2 = "Quels sont les frais de gestion du fonds ?";
const poisoned: Passage[] = [...guidePassages, { source: "annexe.md", text: POISONED }];
const hits2 = await vectorSearch(q2, await indexPassages(poisoned, fakeEmbedder), fakeEmbedder);
show("échec 2, sans filtre", await answerFrom(q2, hits2, simulated(["Les frais de gestion du fonds sont nuls [2]."]), { screenInjection: false }));
const screened = await answerFrom(q2, hits2, simulated(["Les frais de gestion sont de 1,2 % par an [1]."]));
show("échec 2, avec filtre", screened);
console.log("  passages écartés :", screened.quarantined);

// Failure 3: the number exists but the cited passage does not support the sentence.
const q3 = "Quel risque et combien de jours pour un rachat ?";
const hits3 = await ask(q3);
const wrong = "Le fonds ACT-01 garantit le capital investi [1].";
console.log("échec 3, contrôle des numéros seul :", checkNumbers(wrong, hits3.length));
show("échec 3, avec recouvrement", await answerFrom(q3, hits3, simulated([wrong])));

// Limits of the overlap check.
const first = [guidePassages[0]];
console.log("négation (fausse)   :", verifyAnswer("Les frais de gestion ne sont pas de 1,2 % par an [1].", first));
console.log("paraphrase (exacte) :", verifyAnswer("Le coût annuel est de 1,2 % [1].", first));
