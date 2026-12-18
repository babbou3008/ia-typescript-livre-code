import { test } from "node:test";
import assert from "node:assert/strict";
import type { Engine, Message } from "./engine.ts";
import { explain, SYSTEM } from "./explain.ts";

// A recorder: an engine that notes what it is sent, and answers with a fixed text.
function recorder(reply: string) {
  const calls: { system: string; messages: Message[] }[] = [];
  const engine: Engine = async (system, messages) => {
    calls.push({ system, messages });
    return reply;
  };
  return { engine, calls };
}

test("one call: the system prompt and a single user message", async () => {
  const { engine, calls } = recorder("Une phrase.");
  await explain("le TWR", engine);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].system, SYSTEM);
  assert.deepEqual(calls[0].messages, [{ role: "user", content: "Explique : le TWR" }]);
});

test("the system prompt states a role, a format and an exit door", () => {
  assert.match(SYSTEM, /pédagogue/);
  assert.match(SYSTEM, /une seule phrase de 25 mots au plus/);
  assert.match(SYSTEM, /réponds exactement : inconnu/);
});

test("the answer is trimmed", async () => {
  const { engine } = recorder("  Le TWR neutralise les flux.\n");
  assert.equal((await explain("le TWR", engine)).answer, "Le TWR neutralise les flux.");
});

test("'inconnu' is recognised, with or without a capital letter or a final dot", async () => {
  for (const reply of ["inconnu", "Inconnu.", " INCONNU \n"]) {
    assert.equal((await explain("x", recorder(reply).engine)).known, false);
  }
});

test("a real answer that merely contains the word is not taken for the exit door", async () => {
  const { engine } = recorder("Un terme inconnu du grand public : le TWR.");
  assert.equal((await explain("le TWR", engine)).known, true);
});

test("the length limit of the prompt is checked by the code", async () => {
  const short = await explain("x", recorder("Une phrase courte.").engine);
  assert.equal(short.withinLimit, true);
  const long = await explain("x", recorder(Array(40).fill("mot").join(" ")).engine);
  assert.equal(long.withinLimit, false);
  const exact = await explain("x", recorder(Array(25).fill("mot").join(" ")).engine);
  assert.equal(exact.withinLimit, true);
});
