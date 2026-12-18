import test from "node:test";
import assert from "node:assert/strict";
import { simulated, type Engine, type Message } from "./engine.ts";
import { agent } from "./boucle.ts";

// The "recorder" pattern: a fake model that notes what it receives, then replays a script.
function recorder(script: string[]) {
  const seen: Message[][] = [];
  const inner = simulated(script);
  const engine: Engine = async (system, messages) => (seen.push([...messages]), inner(system, messages));
  return { engine, seen };
}
const tools = { get_price: { run: () => "61.42" }, send_order: { run: () => "ok", sensitive: true } };

test("the result of a tool goes back to the model", async () => {
  const { engine, seen } = recorder(['{"type":"tool","name":"get_price","args":{}}', '{"type":"answer","text":"fait"}']);
  await agent("?", engine, tools);
  assert.equal(seen[1].at(-1)?.content, 'Résultat : "61.42"');
});

test("a sensitive tool is refused without approval", async () => {
  const { engine, seen } = recorder(['{"type":"tool","name":"send_order","args":{}}', '{"type":"answer","text":"non"}']);
  await agent("?", engine, tools);
  assert.equal(seen[1].at(-1)?.content, "Action refusée.");
});

test("the number of turns is bounded", async () => {
  const engine = simulated(Array(9).fill('{"type":"tool","name":"get_price","args":{}}'));
  await assert.rejects(agent("?", engine, tools, { maxTurns: 3 }), /nombre de tours/);
});
