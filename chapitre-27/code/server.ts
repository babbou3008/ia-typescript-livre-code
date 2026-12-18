import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { portfolioTools } from "./portfolio.ts";
import type { Repo } from "./repo.ts";

const GLOSSARY = [
  "TWR : produit des (1 + r_i) - 1 par sous-période ; versements et retraits neutralisés.",
  "Max drawdown : plus forte baisse depuis un plus haut (fraction négative).",
].join("\n");

// The portfolio MCP server: the analyst's tools, one resource (the glossary) and one prompt.
export function createPortfolioServer(repo: Repo): McpServer {
  const server = new McpServer({ name: "portfolio", version: "1.0.0" });

  for (const t of portfolioTools(repo)) {
    server.registerTool(
      t.name,
      { description: t.description, inputSchema: t.input.shape, annotations: { readOnlyHint: true } },
      async (args: Record<string, unknown>) => {
        try {
          return { content: [{ type: "text" as const, text: JSON.stringify(await t.run(args)) }] };
        } catch (e) {
          // A business error is a RESULT with isError, not a protocol error: the model can read it and correct itself.
          return { isError: true, content: [{ type: "text" as const, text: `Erreur : ${(e as Error).message}` }] };
        }
      },
    );
  }

  server.registerResource(
    "glossary", "portfolio://glossary",
    { mimeType: "text/markdown", description: "Définitions des indicateurs" },
    async (uri) => ({ contents: [{ uri: uri.href, text: GLOSSARY }] }),
  );

  server.registerPrompt(
    "analyse_portfolio",
    { description: "Analyse complète d'un portefeuille", argsSchema: { portfolio_id: portfolioTools(repo)[1].input.shape.portfolio_id } },
    ({ portfolio_id }) => ({
      messages: [{ role: "user", content: { type: "text", text: `Analyse le portefeuille ${portfolio_id} : valorisation, performance et répartition. Cite les chiffres.` } }],
    }),
  );

  return server;
}
