import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ISIN_FORMAT, PRICES } from "./prices.ts";

// Builds the server. Nothing here knows how it will be reached (stdio, HTTP, memory): that is the transport's job.
export function createPriceServer(): McpServer {
  const server = new McpServer({ name: "prices", version: "1.0.0" });

  // TOOL: an action the model decides to call.
  server.registerTool(
    "get_price",
    {
      title: "Cours d'un titre",
      description: "Cours de clôture du 20 novembre 2026 d'un titre, par code ISIN (données fictives).",
      inputSchema: { isin: z.string().regex(ISIN_FORMAT, "un ISIN a 12 caractères, ex. FR0000120271") },
      annotations: { readOnlyHint: true },
    },
    async ({ isin }) => {
      const line = PRICES[isin];
      if (!line) {
        // A business error: isError tells the model "your call failed", and the message says what to do.
        return {
          isError: true,
          content: [{ type: "text", text: `ISIN inconnu : ${isin}. Lisez la ressource prices://list pour les codes disponibles` }],
        };
      }
      return { content: [{ type: "text", text: JSON.stringify({ isin, ...line }) }] };
    },
  );

  // RESOURCE: read-only data, addressed by a URI. The application or the user attaches it; the model does not "call" it.
  server.registerResource(
    "price-list",
    "prices://list",
    { description: "Les titres suivis, avec leur ISIN", mimeType: "application/json" },
    async (uri) => ({
      contents: [{ uri: uri.href, text: JSON.stringify(Object.entries(PRICES).map(([isin, v]) => ({ isin, name: v.name }))) }],
    }),
  );

  // PROMPT: a parameterised instruction that the user picks.
  server.registerPrompt(
    "price-comment",
    { description: "Commente le cours d'un titre", argsSchema: { isin: z.string() } },
    ({ isin }) => ({
      messages: [
        {
          role: "user",
          content: { type: "text", text: `Donne le cours de ${isin} avec l'outil get_price, puis commente-le en deux phrases, sans conseil d'investissement.` },
        },
      ],
    }),
  );

  return server;
}
