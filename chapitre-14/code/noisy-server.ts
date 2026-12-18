import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createPriceServer } from "./server.ts";

// THE BUG: console.log writes to stdout, which is the protocol channel.
console.log("prices MCP prêt (stdio)");
console.log({ started: true, pid: process.pid }); // an object prints on one line... or several, when it is long
console.log(JSON.stringify({ started: true })); // valid JSON, but not a protocol message
await createPriceServer().connect(new StdioServerTransport());
