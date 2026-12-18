import { chooseEngine, type Engine, type Message } from "./engine.ts";
import { createConversation } from "./conversation.ts";

// A spy: it shows what the model really receives at each turn.
function spy(engine: Engine): Engine {
  return async (system, messages: Message[]) => {
    const chars = messages.reduce((n, m) => n + m.content.length, system.length);
    console.log(`  -> le modèle reçoit ${messages.length} message(s), ${chars} caractères`);
    return engine(system, messages);
  };
}

const engine = spy(chooseEngine(["Le TWR neutralise les flux.", "Le MWR en tient compte.", "Oui : le TWR mesure la gestion.", "Le MWR dépend de vos dépôts.", "Le TWR, donc."]));
const chat = createConversation(engine, "Tu es un assistant de finance. Réponds en deux phrases maximum.", { maxMessages: 5 });

for (const question of ["Explique le TWR.", "Et le MWR ?", "Lequel juge le gérant ?", "Et pour mon épargne ?", "Résume en un mot."]) {
  console.log(`> ${question}`);
  console.log(await chat.send(question));
}
