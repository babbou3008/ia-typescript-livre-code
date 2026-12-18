import type { Engine, Message } from "./engine.ts";

// A toy "model" that can only say what it was given. It is not a language model:
// it makes visible the one thing every real model has in common, the input is all it knows.
export const witness: Engine = async (system, messages) => {
  const last = messages[messages.length - 1];
  return `Consigne : « ${system} ». Je vois ${messages.length} message(s). Dernier : « ${last.content} ».`;
};

if (process.argv[1]?.endsWith("witness.ts")) {
  const system = "Tu es pédagogue.";
  const first: Message = { role: "user", content: "Explique le TWR." };
  const reply1 = await witness(system, [first]);
  console.log("Appel 1 :", reply1);

  // Second question sent alone: the function has kept nothing of the first call.
  const second: Message = { role: "user", content: "Et le MWR ?" };
  console.log("Appel 2 (seul) :", await witness(system, [second]));

  // The caller must send the whole history, again.
  console.log(
    "Appel 2 (avec l'historique) :",
    await witness(system, [first, { role: "assistant", content: reply1 }, second]),
  );
}
