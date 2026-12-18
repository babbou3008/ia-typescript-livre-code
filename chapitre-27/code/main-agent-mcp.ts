import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { agent } from "./agent.ts";
import { simulated } from "./engine.ts";
import { mcpTools } from "./mcp-tools.ts";
import { DEMO_PORTFOLIO } from "./repo.ts";

const call = (name: string, args: unknown) => JSON.stringify({ type: "tool", name, args });
const client = new Client({ name: "agent-client", version: "1.0.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: ["stdio.ts"], stderr: "ignore" }));

// The agent of chapter 7, with tools that live in another process. The scripted "model" first makes a mistake.
const engine = simulated([
  call("list_portfolios", {}),
  call("get_performance", { portfolio_id: DEMO_PORTFOLIO, from: "2026-11-16" }), // "to" is missing
  call("get_performance", { portfolio_id: DEMO_PORTFOLIO, from: "2026-11-16", to: "2026-11-20" }),
  JSON.stringify({ type: "answer", text: "Du 16 au 20 novembre 2026, le portefeuille gagne 2,51 % contre 1,00 % pour l'indice." }),
]);
const answer = await agent("Comment a performé mon PEA sur la semaine ?", engine, await mcpTools(client, { trustReadOnlyHints: true }), { log: console.log });
console.log(answer);
await client.close();
