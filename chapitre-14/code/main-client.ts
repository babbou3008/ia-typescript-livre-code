import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// The client starts the server itself: a real child process, a real pipe.
const transport = new StdioClientTransport({ command: process.execPath, args: ["stdio-server.ts"], stderr: "ignore" });
const client = new Client({ name: "demo-client", version: "1.0.0" });
await client.connect(transport);

const { tools } = await client.listTools();
console.log("outils :", tools.map((t) => `${t.name} (readOnlyHint=${t.annotations?.readOnlyHint})`));

console.log("\n1. appel correct");
console.log(JSON.stringify(await client.callTool({ name: "get_price", arguments: { isin: "FR0000120271" } })));
console.log("\n2. ISIN bien formé mais inconnu");
console.log(JSON.stringify(await client.callTool({ name: "get_price", arguments: { isin: "FR0000000000" } })));
console.log("\n3. argument mal formé");
console.log(JSON.stringify(await client.callTool({ name: "get_price", arguments: { isin: "xyz" } })));
console.log("\n4. lecture de la ressource");
console.log(JSON.stringify((await client.readResource({ uri: "prices://list" })).contents[0]));
console.log("\n5. le prompt, avec son argument");
console.log(JSON.stringify((await client.getPrompt({ name: "price-comment", arguments: { isin: "FR0000131104" } })).messages[0]));

await client.close();
