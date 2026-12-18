import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createPriceServer } from "./server.ts";

// The client launches this file as a child process and talks to it through stdin/stdout.
await createPriceServer().connect(new StdioServerTransport());
console.error("prices MCP prêt (stdio)"); // stderr is free for logs; stdout belongs to the protocol
