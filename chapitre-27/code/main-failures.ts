import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

async function connect(script: string) {
  const transport = new StdioClientTransport({ command: process.execPath, args: [script], stderr: "ignore" });
  transport.onerror = (error) => console.log("  erreur de transport :", error.message.slice(0, 100));
  const client = new Client({ name: "demo-client", version: "1.0.0" });
  await client.connect(transport);
  return client;
}

console.log("1. Un serveur qui écrit un journal sur stdout (stdio-noisy.ts)");
const noisy = await connect("stdio-noisy.ts");
console.log("  connecté malgré tout ; outils :", (await noisy.listTools()).tools.length);
await noisy.close();

console.log("2. Un serveur qui ne peut pas démarrer (le script n'existe pas)");
try {
  await connect("no-such-server.ts");
  console.log("  connecté");
} catch (error) {
  console.log("  connexion impossible :", (error as Error).message);
}
