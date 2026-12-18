import { createServer, type Server } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createPriceServer } from "./server.ts";

// Constant-time comparison, so that response time does not leak how much of the token was right.
function sameToken(received: string | undefined, expected: string): boolean {
  const a = Buffer.from(received ?? "");
  const b = Buffer.from(`Bearer ${expected}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

// A remote MCP server, stateless: a fresh server and transport for each HTTP request.
export function createHttpServer(token: string): Server {
  return createServer(async (req, res) => {
    if (req.url !== "/mcp") return void res.writeHead(404).end();
    if (!sameToken(req.headers.authorization, token)) return void res.writeHead(401).end(); // minimal authentication
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => void transport.close());
    await createPriceServer().connect(transport);
    await transport.handleRequest(req, res);
  });
}
