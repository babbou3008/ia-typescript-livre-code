import type { HookCallback, Options } from "@anthropic-ai/claude-agent-sdk";

// An IBAN-like sequence: two letters, two digits, then 11 to 30 letters/digits (spaces allowed).
const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g;

// Replaces sensitive sequences anywhere in a value, whatever its shape (string, array, object).
export function redact(value: unknown): unknown {
  if (typeof value === "string") return value.replace(IBAN, "[IBAN masqué]");
  if (Array.isArray(value)) return value.map(redact);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v)]));
  }
  return value;
}

// PostToolUse hook: writes one line per call, and masks sensitive data BEFORE the model sees the output.
export function auditAndRedact(log: (line: string) => void): HookCallback {
  return async (input) => {
    if (input.hook_event_name === "PostToolUseFailure") {
      log(`échec  ${input.tool_name} : ${input.error}`);
      return {};
    }
    if (input.hook_event_name !== "PostToolUse") return {};
    log(`outil  ${input.tool_name} (${input.duration_ms ?? "?"} ms)`);
    const cleaned = redact(input.tool_response);
    if (JSON.stringify(cleaned) === JSON.stringify(input.tool_response)) return {};
    log(`masqué ${input.tool_name}`);
    return { hookSpecificOutput: { hookEventName: "PostToolUse", updatedToolOutput: cleaned } };
  };
}

// How the hook is declared. onFailure "block": it is a security hook, so if it crashes the output must NOT go on unmasked
// (the default, "continue", would let the IBAN through).
export function auditHooks(log: (line: string) => void): Options["hooks"] {
  const matcher = { hooks: [auditAndRedact(log)], onFailure: "block" as const };
  return { PostToolUse: [matcher], PostToolUseFailure: [matcher] };
}
