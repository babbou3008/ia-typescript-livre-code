import { query, type Options } from "@anthropic-ai/claude-agent-sdk";
import { collect, type Outcome } from "./report.ts";

// Options shared by every turn. Isolation: no settings file of the machine is read.
const base: Options = { settingSources: [], maxTurns: 5, maxBudgetUsd: 1 };

// Options for one turn: the first has no `resume`, the next ones resume the session of the previous turn.
export function turnOptions(sessionId: string | undefined, extra: Options = {}): Options {
  return { ...base, ...extra, ...(sessionId ? { resume: sessionId } : {}) };
}

// One turn of a conversation. The session id comes back so that the caller can chain the next turn.
export async function ask(prompt: string, sessionId?: string, extra: Options = {}): Promise<Outcome> {
  return collect(query({ prompt, options: turnOptions(sessionId, extra) }));
}
