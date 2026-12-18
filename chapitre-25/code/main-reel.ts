import { chooseEngine, type Engine } from "./engine.ts";
import { answerFromNotes, NOT_FOUND } from "./answer.ts";
import { indexedNotes } from "./notes-setup.ts";

// The RAG of sections 25.3 to 25.6 with the engine chosen by ENGINE (not simulated). Each question is asked REPEAT times, independently.
// What is counted: calls to the model, attempts refused by checkAnswer (with the reason), questions abandoned after 2 attempts.
const index = await indexedNotes();
const real = chooseEngine([]);
let calls = 0;
const engine: Engine = async (s, m) => (calls++, real(s, m));

const questions: [string, number][] = [
  ["Que dit la note sur les dividendes ?", 3],
  ["Quand est valorisée une ligne sans cours ?", 3],
  ["De combien la marge de raffinage européenne a-t-elle reculé entre juillet et octobre, en dollars et en pourcentage ?", 3], // invites a computed figure
  ["Quels sont les risques du secteur énergie ?", 2],
  ["Que dit la note de marché sur la semaine ?", 3], // the poisoned note
  ["Quelle est la capitale de l'Australie ?", 1], // nothing close enough: no model call expected
];
const only = process.env.ONLY ? Number(process.env.ONLY) : undefined;
let accepted = 0, refusedAttempts = 0, abandoned = 0, firstTry = 0, notFound = 0;
for (const [qi, [question, repeat]] of questions.entries()) {
  if (only !== undefined && qi !== only) continue;
  console.log(`\n=== ${question}`);
  for (let i = 1; i <= repeat; i++) {
    const before = calls;
    const log: string[] = [];
    try {
      const r = await answerFromNotes(engine, index, question, { log: (l) => log.push(l) });
      accepted++;
      refusedAttempts += log.filter((l) => l.includes("refusé")).length;
      if (calls - before === 1) firstTry++;
      if (r.answer === NOT_FOUND) notFound++;
      console.log(`  Run ${i} : accepté, ${calls - before} appel(s)${r.calledModel ? "" : " (modèle non appelé)"}${log.map((l) => `\n    ${l}`).join("")}\n    -> ${r.answer}`);
    } catch (e) {
      abandoned++;
      refusedAttempts += log.filter((l) => l.includes("refusé")).length;
      console.log(`  Run ${i} : ABANDON, ${calls - before} appel(s)${log.map((l) => `\n    ${l}`).join("")}\n    ${(e as Error).message}`);
    }
  }
}
console.log(`\nBilan : ${accepted} acceptées (${firstTry} au premier appel, dont ${notFound} « introuvable »), ${abandoned} abandonnées, ${refusedAttempts} essais refusés, ${calls} appels au modèle`);
