// Hand test of section 5.8: does the conversation remember the first name? Run with ENGINE=ollama (or api, subscription).
import { chooseEngine } from "./engine.ts";
import { createConversation } from "./conversation.ts";
const chat = createConversation(chooseEngine(), "Tu es un assistant de finance. Réponds en deux phrases maximum.", { maxMessages: 5 });
for (const q of ["Je m'appelle Camille et j'ai un PEA.", "Explique le TWR en une phrase.", "Comment je m'appelle ?"]) {
  console.log("> " + q); console.log(await chat.send(q));
}
