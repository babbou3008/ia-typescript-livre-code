import { test } from "node:test";
import assert from "node:assert/strict";
import { simulated, type Engine, type Message } from "./engine.ts";
import { witness } from "./witness.ts";
import { commentLine, euros, valueCents } from "./commentary.ts";

// A recorder: an engine that notes what it is sent, and answers with a fixed text.
function recorder(reply: string) {
  const calls: { system: string; messages: Message[] }[] = [];
  const engine: Engine = async (system, messages) => {
    calls.push({ system, messages: structuredClone(messages) });
    return reply;
  };
  return { engine, calls };
}

test("an engine is a plain async function that returns text", async () => {
  const engine: Engine = simulated(["bonjour"]);
  const reply = engine("consigne", [{ role: "user", content: "salut" }]);
  assert.ok(reply instanceof Promise);
  assert.equal(await reply, "bonjour");
});

test("the function keeps nothing from one call to the next", async () => {
  const system = "Tu es pédagogue.";
  const alone = await witness(system, [{ role: "user", content: "Et le MWR ?" }]);
  assert.match(alone, /Je vois 1 message/);
  assert.doesNotMatch(alone, /TWR/);
});

test("the caller sends the whole history", async () => {
  const history: Message[] = [
    { role: "user", content: "Explique le TWR." },
    { role: "assistant", content: "Le TWR neutralise les flux." },
    { role: "user", content: "Et le MWR ?" },
  ];
  const reply = await witness("s", history);
  assert.match(reply, /Je vois 3 message/);
});

test("the figure comes from the code, not from the model", async () => {
  assert.equal(valueCents({ name: "x", quantity: 120, priceCents: 6142 }), 737040);
  assert.equal(euros(737040), "7370,40 €");
  const { engine, calls } = recorder("Un commentaire.");
  const out = await commentLine({ name: "TotalEnergies", quantity: 120, priceCents: 6142 }, engine);
  assert.equal(out.figure, "7370,40 €");
  assert.match(calls[0].messages[0].content, /7370,40 €/);
  assert.match(calls[0].system, /sans en calculer d'autre/);
});

test("a reply cut by the length limit is not valid JSON", async () => {
  const { extractJson } = await import("./engine.ts");
  assert.throws(() => extractJson('{"isin":"FR0000120271","quantity":120,"pri'), SyntaxError);
});
