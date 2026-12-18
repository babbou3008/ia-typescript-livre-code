import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { simulated } from "./engine.ts";
import { agent } from "./agent.ts";
import { mcpTools } from "./mcp-tools.ts";
import { DEMO_PORTFOLIO, demoRepo } from "./repo.ts";
import { createPortfolioServer } from "./server.ts";

const text = (r: Awaited<ReturnType<Client["callTool"]>>) => (r.content as { text: string }[])[0].text;

// A client plugged straight into the server, in memory: same protocol, no process (fast tests of the content).
async function memoryClient() {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createPortfolioServer(demoRepo()).connect(serverSide);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientSide);
  return client;
}

// A client that starts the real server process (slower tests of what the in-memory link cannot show).
async function processClient(script = "stdio.ts") {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [script], stderr: "ignore" }));
  return client;
}

test("exposes the four tools, all declared read-only", async () => {
  const client = await memoryClient();
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name), ["list_portfolios", "get_valuation", "get_performance", "get_allocation"]);
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true));
  assert.deepEqual(tools[1].inputSchema.required, ["portfolio_id", "date"]);
});

test("values the demo portfolio with exact numbers", async () => {
  const client = await memoryClient();
  const r = await client.callTool({ name: "get_valuation", arguments: { portfolio_id: DEMO_PORTFOLIO, date: "2026-11-20" } });
  assert.equal(JSON.parse(text(r)).total_eur, "10747.00"); // 100 x 61.42 + 50 x 72.10 + 1 000 of cash
});

test("computes performance and risk", async () => {
  const client = await memoryClient();
  const r = await client.callTool({ name: "get_performance", arguments: { portfolio_id: DEMO_PORTFOLIO, from: "2026-11-16", to: "2026-11-20" } });
  assert.deepEqual(JSON.parse(text(r)), { from: "2026-11-16", to: "2026-11-20", days: 5, twr: "0.025091", benchmark_twr: "0.010000", max_drawdown: "-0.023463" });
});

test("a business error is a result with isError, readable by the model", async () => {
  const client = await memoryClient();
  const r = await client.callTool({ name: "get_valuation", arguments: { portfolio_id: DEMO_PORTFOLIO, date: "2026-12-31" } });
  assert.equal(r.isError, true);
  assert.match(text(r), /^Erreur : Aucun cours/);
});

test("a portfolio that is not the user's is refused", async () => {
  const client = await memoryClient();
  const r = await client.callTool({ name: "get_valuation", arguments: { portfolio_id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", date: "2026-11-20" } });
  assert.equal(r.isError, true);
  assert.match(text(r), /Portefeuille inconnu/);
});

test("invalid arguments are refused before the tool runs", async () => {
  const client = await memoryClient();
  const r = await client.callTool({ name: "get_valuation", arguments: { portfolio_id: "abc", date: "2026-11-20" } });
  assert.equal(r.isError, true);
  assert.match(text(r), /Invalid UUID/);
});

test("serves the glossary resource and the analysis prompt", async () => {
  const client = await memoryClient();
  assert.match(((await client.readResource({ uri: "portfolio://glossary" })).contents[0] as { text: string }).text, /TWR/);
  const p = await client.getPrompt({ name: "analyse_portfolio", arguments: { portfolio_id: DEMO_PORTFOLIO } });
  assert.match(JSON.stringify(p.messages), new RegExp(DEMO_PORTFOLIO));
});

test("a real process answers over stdio", async () => {
  const client = await processClient();
  const r = await client.callTool({ name: "get_allocation", arguments: { portfolio_id: DEMO_PORTFOLIO, date: "2026-11-20" } });
  assert.deepEqual(JSON.parse(text(r)).by_class, [{ label: "Action", value_eur: "9747.00", weight: "0.9070" }, { label: "Trésorerie", value_eur: "1000.00", weight: "0.0930" }]);
  await client.close();
});

test("the server writes nothing on stdout until it is spoken to; its log goes to stderr", async () => {
  const child = spawn(process.execPath, ["stdio.ts"], { stdio: ["pipe", "pipe", "pipe"] });
  let out = "", err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  await new Promise((resolve) => setTimeout(resolve, 1500));
  child.stdin.end();
  await new Promise((resolve) => child.on("close", resolve));
  assert.equal(out, "");
  assert.match(err, /prêt \(stdio\)/);
});

test("the raw protocol: one JSON-RPC message per line", async () => {
  const child = spawn(process.execPath, ["stdio.ts"], { stdio: ["pipe", "pipe", "ignore"] });
  const reply = new Promise<string>((resolve) => child.stdout.once("data", (d) => resolve(String(d))));
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "0" } } }) + "\n");
  const line = (await reply).trim();
  child.stdin.end();
  const message = JSON.parse(line);
  assert.equal(message.id, 1);
  assert.equal(message.result.serverInfo.name, "portfolio");
});

test("a server that logs on stdout is reported by this SDK's client, which carries on", async () => {
  const errors: string[] = [];
  const transport = new StdioClientTransport({ command: process.execPath, args: ["stdio-noisy.ts"], stderr: "ignore" });
  transport.onerror = (e) => errors.push(e.message);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(transport);
  assert.equal((await client.listTools()).tools.length, 4);
  assert.equal(errors.length, 1);
  await client.close();
});

test("a server that cannot start makes connect fail", async () => {
  await assert.rejects(processClient("no-such-server.ts"), /Connection closed/);
});

test("adapter: tools of another process work in the agent loop, and the server's errors come back as one line", async () => {
  const client = await memoryClient();
  const lines: string[] = [];
  const engine = simulated([
    JSON.stringify({ type: "tool", name: "get_valuation", args: { portfolio_id: DEMO_PORTFOLIO, date: "2026-12-31" } }),
    JSON.stringify({ type: "answer", text: "Pas de cours à cette date." }),
  ]);
  await agent("?", engine, await mcpTools(client, { trustReadOnlyHints: true }), { log: (l) => lines.push(l) });
  assert.match(lines[0], /^tour 1 : Erreur : Aucun cours/);
});

test("adapter: arguments are checked on the client side too", async () => {
  const client = await memoryClient();
  const lines: string[] = [];
  const engine = simulated([
    JSON.stringify({ type: "tool", name: "get_performance", args: { portfolio_id: DEMO_PORTFOLIO, from: "2026-11-16" } }),
    JSON.stringify({ type: "answer", text: "ok" }),
  ]);
  await agent("?", engine, await mcpTools(client, { trustReadOnlyHints: true }), { log: (l) => lines.push(l) });
  assert.match(lines[0], /^tour 1 : Erreur : to : /);
});

test("adapter: a read-only hint is not trusted unless you say so", async () => {
  const client = await memoryClient();
  assert.ok(Object.values(await mcpTools(client)).every((t) => t.sensitive === true));
  assert.ok(Object.values(await mcpTools(client, { trustReadOnlyHints: true })).every((t) => t.sensitive === false));

  const asked: string[] = [];
  const engine = simulated([JSON.stringify({ type: "tool", name: "list_portfolios", args: {} }), JSON.stringify({ type: "answer", text: "ok" })]);
  await agent("?", engine, await mcpTools(client), { approve: async (name) => (asked.push(name), true) });
  assert.deepEqual(asked, ["list_portfolios"]);
});
