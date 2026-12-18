import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createHttpServer } from "./http-server.ts";

const TOKEN = "jeton-de-demonstration"; // in production: a long random secret from a secrets manager
const http = createHttpServer(TOKEN).listen(0, "127.0.0.1"); // port 0: the system picks a free port
await new Promise((resolve) => http.once("listening", resolve));
const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`;

// 1. Without a token.
console.log("sans jeton      :", (await fetch(url, { method: "POST" })).status);
console.log("mauvais jeton   :", (await fetch(url, { method: "POST", headers: { authorization: "Bearer autre" } })).status);

// 2. A real MCP client with the right token.
const client = new Client({ name: "demo-client", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { authorization: `Bearer ${TOKEN}` } } }));
console.log("avec le jeton   : outils =", (await client.listTools()).tools.map((t) => t.name));
console.log("appel           :", JSON.stringify((await client.callTool({ name: "get_price", arguments: { isin: "FR0000131104" } })).content));
await client.close();
http.close();
