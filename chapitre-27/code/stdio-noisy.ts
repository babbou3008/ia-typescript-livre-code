import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createPortfolioServer } from "./server.ts";
import { demoRepo } from "./repo.ts";

// THE CLASSIC MISTAKE: a log on stdout, which is the protocol channel.
console.log("portfolio MCP : prêt");
await createPortfolioServer(demoRepo()).connect(new StdioServerTransport());
