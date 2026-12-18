import test from "node:test";
import assert from "node:assert/strict";
import { simulated, type Engine, type Message } from "./engine.ts";
import { agent } from "./agent.ts";
import { tools } from "./tools.ts";

const call = (name: string, args: unknown) => JSON.stringify({ type: "tool", name, args });
const answer = (text: string) => JSON.stringify({ type: "answer", text });

function recorder(script: string[]) {
  const seen: Message[][] = [];
  const inner = simulated(script);
  const engine: Engine = async (system, messages) => {
    seen.push([...messages]);
    return inner(system, messages);
  };
  return { engine, seen };
}

test("calls the tools in turn, then answers", async () => {
  const engine = simulated([call("get_price", { isin: "FR0000120271" }), call("multiply", { a: "10", b: "61.42" }), answer("614,20 €")]);
  assert.equal(await agent("?", engine, tools), "614,20 €");
});

test("gives the tool result back to the model", async () => {
  const { engine, seen } = recorder([call("get_price", { isin: "FR0000120271" }), answer("ok")]);
  await agent("?", engine, tools);
  assert.equal(seen[1].at(-1)?.content, 'Résultat de get_price : "61.42"');
});

test("the multiplication is exact", async () => {
  const { engine, seen } = recorder([call("multiply", { a: "0.1", b: "3" }), answer("ok")]);
  await agent("?", engine, tools);
  assert.equal(seen[1].at(-1)?.content, 'Résultat de multiply : "0.3"'); // 0.1 * 3 is 0.30000000000000004 in floating point
});

test("an unknown tool is reported to the model, which can correct itself", async () => {
  const { engine, seen } = recorder([call("get_prix", {}), call("get_price", { isin: "FR0000131104" }), answer("58,10 €")]);
  assert.equal(await agent("?", engine, tools), "58,10 €");
  assert.match(seen[1].at(-1)!.content, /outil inconnu : get_prix/);
});

test("invalid arguments are reported, not executed", async () => {
  const { engine, seen } = recorder([call("multiply", { a: "dix", b: "2" }), answer("ok")]);
  await agent("?", engine, tools);
  assert.match(seen[1].at(-1)!.content, /^Erreur : /);
});

test("errors are short and readable by the model", async () => {
  const { engine, seen } = recorder([call("multiply", { a: "dix", b: "2" }), "Je cherche.", answer("ok")]);
  await agent("?", engine, tools);
  assert.equal(seen[1].at(-1)!.content, 'Erreur : a : nombre décimal avec un point, ex. "61.42". Corrige et réessaie.');
  assert.equal(seen[2].at(-1)!.content, "Erreur : réponse illisible : un objet JSON est attendu. Corrige et réessaie.");
});

test("a tool that throws does not stop the agent", async () => {
  const failing = { boom: { description: "x", schema: tools.get_price.schema, run: () => { throw new Error("base injoignable"); } } };
  const { engine, seen } = recorder([call("boom", { isin: "X" }), answer("désolé")]);
  assert.equal(await agent("?", engine, failing), "désolé");
  assert.match(seen[1].at(-1)!.content, /base injoignable/);
});

test("gives up after the allowed number of turns", async () => {
  const engine = simulated(Array(10).fill(call("get_price", { isin: "FR0000120271" })));
  await assert.rejects(agent("?", engine, tools, { maxTurns: 3 }), /pas de réponse après 3 tours/);
});

test("a sensitive tool is refused unless a human approves", async () => {
  const order = call("send_order", { isin: "FR0000120271", quantity: 5 });
  const refused = recorder([order, answer("ordre non passé")]);
  await agent("?", refused.engine, tools);                                   // no approve function: refused
  assert.match(refused.seen[1].at(-1)!.content, /Action refusée/);

  const accepted = recorder([order, answer("fait")]);
  await agent("?", accepted.engine, tools, { approve: async () => true });
  assert.match(accepted.seen[1].at(-1)!.content, /ordre enregistré : 5 x FR0000120271/);
});

test("the human is shown the validated arguments", async () => {
  let asked: unknown;
  await agent("?", simulated([call("send_order", { isin: "FR0000120271", quantity: 5 }), answer("ok")]), tools, {
    approve: async (name, args) => { asked = { name, args }; return false; },
  });
  assert.deepEqual(asked, { name: "send_order", args: { isin: "FR0000120271", quantity: 5 } });
});
