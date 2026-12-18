import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { DEMO_PORTFOLIO } from "./repo.ts";

// The client starts the server as a real child process and talks to it through its stdin and stdout.
const transport = new StdioClientTransport({ command: process.execPath, args: ["stdio.ts"], stderr: "pipe" });
let serverLog = "";
transport.stderr?.on("data", (d) => (serverLog += d));
const client = new Client({ name: "demo-client", version: "1.0.0" });
await client.connect(transport);

console.log("serveur :", client.getServerVersion());
const { tools } = await client.listTools();
for (const t of tools) console.log("outil :", t.name, "| lecture seule :", t.annotations?.readOnlyHint, "| arguments :", Object.keys(t.inputSchema.properties ?? {}).join(", ") || "aucun");

const text = (r: Awaited<ReturnType<typeof client.callTool>>) => (r.content as { text: string }[])[0].text;

console.log("\n-- appel valide");
console.log(text(await client.callTool({ name: "get_valuation", arguments: { portfolio_id: DEMO_PORTFOLIO, date: "2026-11-20" } })).slice(0, 90) + "…");

console.log("\n-- erreur métier (date sans cours)");
const bad = await client.callTool({ name: "get_valuation", arguments: { portfolio_id: DEMO_PORTFOLIO, date: "2026-12-31" } });
console.log("isError :", bad.isError, "|", text(bad));

console.log("\n-- arguments invalides (identifiant qui n'est pas un uuid)");
const invalid = await client.callTool({ name: "get_valuation", arguments: { portfolio_id: "abc", date: "2026-11-20" } });
console.log("isError :", invalid.isError, "|", text(invalid).slice(0, 200));

console.log("\n-- ressource");
const [glossary] = (await client.readResource({ uri: "portfolio://glossary" })).contents;
console.log("text" in glossary ? glossary.text : "(contenu binaire)");

console.log("\n-- prompt");
console.log(JSON.stringify((await client.getPrompt({ name: "analyse_portfolio", arguments: { portfolio_id: DEMO_PORTFOLIO } })).messages[0]));

await client.close();
console.log("\n-- stderr du serveur (son journal, séparé du protocole)");
console.log(serverLog.trim());
