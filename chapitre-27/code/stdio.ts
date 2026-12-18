import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createPortfolioServer } from "./server.ts";
import { demoRepo } from "./repo.ts";

// Started by a client (Claude Code, an agent, our tests): stdout belongs to the protocol, logs go to stderr.
await createPortfolioServer(demoRepo()).connect(new StdioServerTransport());
console.error("portfolio MCP : prêt (stdio)");
