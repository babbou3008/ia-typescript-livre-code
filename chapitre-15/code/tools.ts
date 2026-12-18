import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { annualFee, FUNDS } from "./funds.ts";

const text = (t: string, isError = false) => ({ content: [{ type: "text" as const, text: t }], ...(isError ? { isError } : {}) });

// Three tools that run inside YOUR process: no separate MCP server to start.
// `comments` is where save_comment writes (a real application would use a database).
export function createFundsServer(comments: string[]) {
  return createSdkMcpServer({
    name: "funds",
    version: "1.0.0",
    tools: [
      tool(
        "get_fee",
        "Frais annuels d'un fonds, en pourcentage, par code (ex. ACT-01).",
        { code: z.string() },
        async ({ code }) => {
          const fund = FUNDS[code];
          return fund ? text(fund.feePercent) : text(`Fonds inconnu : ${code}. Codes connus : ${Object.keys(FUNDS).join(", ")}`, true);
        },
        { annotations: { readOnlyHint: true } },
      ),
      tool(
        "compute_fee",
        'Frais annuels exacts, en euros, d\'un montant. Arguments : amount (texte, ex. "10000"), code du fonds.',
        { amount: z.string().regex(/^\d+(\.\d+)?$/, 'nombre décimal avec un point, ex. "10000"'), code: z.string() },
        async ({ amount, code }) => {
          const fund = FUNDS[code];
          return fund ? text(annualFee(amount, fund.feePercent)) : text(`Fonds inconnu : ${code}`, true);
        },
        { annotations: { readOnlyHint: true } },
      ),
      tool(
        "save_comment",
        "Enregistre un commentaire sur un fonds. MODIFIE les données : demande l'accord d'un humain.",
        { code: z.string(), comment: z.string().min(1).max(500) },
        async ({ code, comment }) => {
          comments.push(`${code}: ${comment}`);
          return text("commentaire enregistré");
        },
      ),
    ],
  });
}
