import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({ command: process.execPath, args: ["noisy-server.ts"], stderr: "ignore" });
const client = new Client({ name: "demo-client", version: "1.0.0" });

// The transport reports every stdout line that is not a protocol message.
const errors: string[] = [];
transport.onerror = (e) => errors.push(e.message.replace(/\s+/g, " ").slice(0, 70));

await client.connect(transport, { timeout: 3000 });
console.log("connecté :", client.getServerVersion());
console.log("outils :", (await client.listTools()).tools.map((t) => t.name));
console.log(`${errors.length} lignes parasites rejetées par le client :`);
for (const e of errors) console.log(" -", e);
await client.close();
