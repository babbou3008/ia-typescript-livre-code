import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { agent } from "./agent.ts";
import { mcpTools } from "./bridge.ts";
import { simulated, type Engine, type Message } from "./engine.ts";
import { createPriceServer } from "./server.ts";

async function connect(server: McpServer): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientSide);
  return client;
}
const call = (name: string, args: unknown) => JSON.stringify({ type: "tool", name, args });
const answer = (text: string) => JSON.stringify({ type: "answer", text });

function recorder(script: string[]) {
  const seen: Message[][] = [];
  const inner = simulated(script);
  const engine: Engine = async (system, messages) => (seen.push([...messages]), inner(system, messages));
  return { engine, seen };
}

test("the model gets the MCP error message and corrects itself", async () => {
  const client = await connect(createPriceServer());
  const { engine, seen } = recorder([call("get_price", { isin: "FR0000000000" }), call("get_price", { isin: "FR0000120271" }), answer("61,42 €")]);
  assert.equal(await agent("?", engine, await mcpTools(client)), "61,42 €");
  assert.match(seen[1].at(-1)!.content, /^Erreur : ISIN inconnu : FR0000000000/);
  assert.match(seen[2].at(-1)!.content, /61\.42/);
});

test("a read-only tool needs no approval, any other tool does", async () => {
  const server = new McpServer({ name: "t", version: "1.0.0" });
  server.registerTool("peek", { description: "lit", annotations: { readOnlyHint: true } }, async () => ({ content: [{ type: "text", text: "ok" }] }));
  server.registerTool("poke", { description: "écrit", inputSchema: { x: z.string() } }, async () => ({ content: [{ type: "text", text: "fait" }] }));
  const tools = await mcpTools(await connect(server));
  assert.equal(tools.peek.sensitive, false);
  assert.equal(tools.poke.sensitive, true);
});

test("a tool that is not declared read-only is refused when nobody approves", async () => {
  const server = new McpServer({ name: "t", version: "1.0.0" });
  let executed = false;
  server.registerTool("poke", { description: "écrit" }, async () => ((executed = true), { content: [{ type: "text", text: "fait" }] }));
  const { engine, seen } = recorder([call("poke", {}), answer("ok")]);
  await agent("?", engine, await mcpTools(await connect(server)));
  assert.equal(executed, false);
  assert.match(seen[1].at(-1)!.content, /Action refusée/);
});
