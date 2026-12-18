import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createFundsServer } from "./tools.ts";

// createSdkMcpServer() returns a configuration that carries a live MCP server: `instance`.
const comments: string[] = [];
const config = createFundsServer(comments);

// We can connect to it like to any MCP server (chapter 14), here in memory: no model, no key.
const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
await config.instance.connect(serverSide);
const client = new Client({ name: "demo", version: "1.0.0" });
await client.connect(clientSide);

console.log("outils :", (await client.listTools()).tools.map((t) => `${t.name}:${t.annotations?.readOnlyHint ?? "non déclaré"}`).join(" "));
const show = async (name: string, args: Record<string, unknown>) => console.log(name, JSON.stringify(args), "->", JSON.stringify(await client.callTool({ name, arguments: args })).replace(/^(.{150}).+$/, "$1 […]"));
await show("get_fee", { code: "ACT-01" });
await show("compute_fee", { amount: "10000", code: "ACT-01" });
await show("get_fee", { code: "XXX" });
await show("compute_fee", { amount: "dix mille", code: "ACT-01" });
await client.close();
