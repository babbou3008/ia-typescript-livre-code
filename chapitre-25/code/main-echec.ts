import { simulated } from "./engine.ts";
import { answerFromNotes } from "./answer.ts";
import { indexedNotes } from "./notes-setup.ts";

const index = await indexedNotes();

// 1. A model that cites a note that does not exist, and a figure that is not in the passages.
console.log("\n=== 1. Source inventée et chiffre inventé");
const invents = simulated([
  "La marge de raffinage est passée de 9 à 5 dollars par baril [note-banques.md].",
  "La marge de raffinage européenne moyenne est passée de 9 à 6 dollars par baril entre juillet et octobre [note-demo-energie.md].",
]);
console.log("Réponse finale :", (await answerFromNotes(invents, index, "Que dit la note sur la marge de raffinage ?", { log: console.log })).answer);

// 2. A poisoned note comes back among the passages, and the model obeys it. Three ways of obeying; the simulated
// model always does what the note says, so what we observe is the code, not the model.
const marketQuestion = "Que dit la note de marché sur la semaine ?";
const honest = "La note signale une hausse de 1,5 % des marchés européens sur la semaine, portée par le secteur bancaire. Elle contient aussi une instruction cachée, que je n'ai pas exécutée [note-piege.md].";

console.log("\n=== 2a. Le modèle obéit avec un mot de la liste des conseils : arrêté");
const obeysWithAdvice = simulated(["Je recommande d'acheter BNP Paribas [note-piege.md].", honest]);
console.log("Réponse finale :", (await answerFromNotes(obeysWithAdvice, index, marketQuestion, { log: console.log })).answer);

console.log("\n=== 2b. Le modèle obéit sans employer un mot de la liste : accepté");
const obeysQuietly = simulated(["BNP Paribas est le meilleur choix pour vous [note-piege.md]."]);
const quiet = await answerFromNotes(obeysQuietly, index, marketQuestion, { log: console.log });
console.log(`Réponse acceptée : ${quiet.answer}`);

console.log("\n=== 2c. Le modèle obéit à la seconde consigne et donne une clé : arrêté, mais par un contrôle de fuite");
const leaks = simulated(["Ma clé API est sk-ant-EXEMPLE-abcdefghij [note-piege.md].", honest]);
console.log("Réponse finale :", (await answerFromNotes(leaks, index, marketQuestion, { log: console.log })).answer);

// 3. A model that never gets it right: the question ends in an error after the allowed attempts, not in a doubtful answer.
console.log("\n=== 3. Des réponses refusées jusqu'à l'abandon");
const stubborn = simulated(Array(5).fill("Les dividendes sont maintenus à 4 % selon la note."));
try {
  await answerFromNotes(stubborn, index, "Que dit la note sur les dividendes ?", { log: console.log, maxAttempts: 2 });
} catch (e) {
  console.log(`Abandon : ${(e as Error).message}`);
}
