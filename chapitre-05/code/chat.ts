import { createInterface } from "node:readline";
import { chooseEngine } from "./engine.ts";
import { createConversation, loadHistory, saveHistory } from "./conversation.ts";

const FILE = "history.json";
// Simulation by default: it has only two replies, so a third question fails (and is reported, see below).
const engine = chooseEngine(["Le TWR neutralise les flux.", "Le MWR en tient compte : il dépend de vos dépôts."]);
const chat = createConversation(engine, "Tu es un assistant de finance. Réponds en deux phrases maximum.", {}, await loadHistory(FILE));
console.log(`(${chat.history().length} message(s) retrouvé(s))`);

const rl = createInterface({ input: process.stdin });
for await (const question of rl) {
  if (!question || question === "exit") break;
  if (!process.stdin.isTTY) console.log(`> ${question}`); // piped input is not echoed by the terminal
  try {
    console.log(await chat.send(question));
    await saveHistory(FILE, chat.history());
  } catch (error) {
    console.log(`erreur : ${(error as Error).message} (la question n'est pas gardée, vous pouvez réessayer)`);
  }
}
rl.close();
