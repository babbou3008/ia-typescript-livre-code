import { simulated } from "./engine.ts";
import { answerFromNotes, showAnswer } from "./answer.ts";
import { indexedNotes } from "./notes-setup.ts";

const index = await indexedNotes(true);

// The simulated model answers the two questions that the notes cover; for the third, it must not be called.
const engine = simulated([
  "Les grandes compagnies du secteur maintiennent leur dividende, avec un taux de distribution inférieur à 50 % des flux de trésorerie disponibles [note-demo-energie.md].",
  "Une ligne sans cours du jour est valorisée au dernier cours connu dans les cinq jours ouvrés précédents ; au-delà, la valorisation échoue [methodologie-portfoliolab.md].",
]);

for (const question of ["Que dit la note sur les dividendes ?", "Quand est valorisée une ligne sans cours ?", "Quelle est la capitale de l'Australie ?"]) {
  console.log(`\n=== ${question}`);
  const result = await answerFromNotes(engine, index, question, { log: console.log });
  console.log(showAnswer(result));
  console.log(`(modèle appelé : ${result.calledModel ? "oui" : "non"})`);
}
