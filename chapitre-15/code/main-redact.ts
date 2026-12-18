import type { HookInput } from "@anthropic-ai/claude-agent-sdk";
import { auditAndRedact } from "./audit.ts";

const lines: string[] = [];
const hook = auditAndRedact((l) => lines.push(l));
const post = (tool_name: string, tool_response: unknown): HookInput =>
  ({ hook_event_name: "PostToolUse", session_id: "s", transcript_path: "", cwd: ".", tool_name, tool_input: {}, tool_use_id: "t", tool_response, duration_ms: 3 }) as HookInput;
const opts = { signal: new AbortController().signal };

// An account sheet that a tool returns: the IBAN must not reach the model.
const sheet = { content: [{ type: "text", text: "Titulaire : Dupont ; IBAN FR76 3000 6000 0112 3456 7890 189 ; solde 1 250,00 EUR" }] };
console.log("1. fiche avec IBAN   ->", JSON.stringify(await hook(post("mcp__bank__get_account", sheet), "t", opts)));
console.log("2. rien à masquer    ->", JSON.stringify(await hook(post("mcp__funds__get_fee", { content: [{ type: "text", text: "1.2" }] }), "t", opts)));
const failure = { hook_event_name: "PostToolUseFailure", session_id: "s", transcript_path: "", cwd: ".", tool_name: "mcp__funds__get_fee", tool_input: {}, tool_use_id: "t", error: "délai dépassé" } as HookInput;
console.log("3. échec d'un outil  ->", JSON.stringify(await hook(failure, "t", opts)));
console.log("journal :");
console.log(lines.join("\n"));
