import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

export type Outcome = {
  ok: boolean;
  text: string; // final answer, or a readable reason for the failure
  sessionId?: string;
  costUsd?: number;
  denials: string[]; // tools the permission layer refused
  structured?: unknown; // the validated-by-the-SDK JSON when outputFormat was set (check it again!)
};

const REASONS: Record<string, string> = {
  error_max_turns: "nombre de tours maximal atteint",
  error_max_budget_usd: "budget en dollars dépassé",
  error_during_execution: "erreur pendant l'exécution",
  error_max_structured_output_retries: "sortie structurée invalide après plusieurs essais",
};

// Same as chapter 13, plus the structured output.
// Reads the whole message stream of a query() and keeps what an application needs.
export async function collect(stream: AsyncIterable<SDKMessage>): Promise<Outcome> {
  const outcome: Outcome = { ok: false, text: "aucun résultat reçu", denials: [] };
  for await (const m of stream) {
    if (m.type === "system" && m.subtype === "init") outcome.sessionId = m.session_id;
    if (m.type !== "result") continue;
    outcome.costUsd = m.total_cost_usd;
    outcome.denials = m.permission_denials.map((d) => d.tool_name);
    if (m.subtype === "success") {
      outcome.ok = !m.is_error;
      outcome.text = m.result;
      outcome.structured = m.structured_output;
    } else {
      outcome.text = `Échec : ${REASONS[m.subtype] ?? m.subtype}`;
    }
  }
  return outcome;
}
