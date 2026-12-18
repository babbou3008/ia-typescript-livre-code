import { query, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { collect } from "./report.ts";

// Streaming input: the prompt is an async iterable of user messages, so more can be sent while the agent works.
async function* userMessages(): AsyncGenerator<SDKUserMessage, void> {
  yield { type: "user", message: { role: "user", content: "Quels sont les frais du fonds ACT-01 ?" }, parent_tool_use_id: null };
  // ...later, after something happened in your application:
  yield { type: "user", message: { role: "user", content: "Et ceux de OBL-02 ?" }, parent_tool_use_id: null };
}

const abort = new AbortController();
const q = query({
  prompt: userMessages(),
  options: { settingSources: [], maxTurns: 6, maxBudgetUsd: 1, abortController: abort },
});

// Control methods of the running query (the types say they exist in streaming input mode).
setTimeout(() => void q.interrupt(), 60_000).unref(); // stop the current turn after one minute
// abort.abort() would cancel the whole query and clean up its resources.
const outcome = await collect(q);
console.log(outcome.text);
