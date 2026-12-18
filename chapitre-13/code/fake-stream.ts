import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

// Builds a message stream that looks like the one query() yields, for tests and demos.
// The real messages carry dozens of fields; we only fill those that collect() reads,
// hence the cast: it is the price of a stream written by hand.
type Result =
  | { subtype: "success"; result: string }
  | { subtype: "error_max_turns" | "error_max_budget_usd" | "error_during_execution" };

export async function* fakeStream(sessionId: string, result: Result, denied: string[] = []): AsyncGenerator<SDKMessage, void> {
  yield { type: "system", subtype: "init", session_id: sessionId } as unknown as SDKMessage;
  yield { type: "assistant", session_id: sessionId } as unknown as SDKMessage;
  yield {
    type: "result",
    ...result,
    is_error: result.subtype !== "success",
    session_id: sessionId,
    total_cost_usd: { success: 0.0412, error_max_budget_usd: 2.0031, error_max_turns: 0.3120, error_during_execution: 0.0007 }[result.subtype],
    permission_denials: denied.map((tool_name) => ({ tool_name, tool_use_id: "t", tool_input: {} })),
  } as unknown as SDKMessage;
}
