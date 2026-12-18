import test from "node:test";
import assert from "node:assert/strict";
import type { HookInput } from "@anthropic-ai/claude-agent-sdk";
import { auditAndRedact, auditHooks, redact } from "./audit.ts";

const opts = { signal: new AbortController().signal };
const base = { session_id: "s", transcript_path: "", cwd: ".", tool_input: {}, tool_use_id: "t" };
const post = (tool_response: unknown) => ({ ...base, hook_event_name: "PostToolUse", tool_name: "mcp__x__y", tool_response, duration_ms: 5 }) as HookInput;

test("redact masks an IBAN with spaces or without", () => {
  assert.equal(redact("IBAN FR7630006000011234567890189 ok"), "IBAN [IBAN masqué] ok");
  assert.equal(redact("IBAN FR76 3000 6000 0112 3456 7890 189 ok"), "IBAN [IBAN masqué] ok");
});

test("redact keeps the shape of what it receives", () => {
  const input = { content: [{ type: "text", text: "FR7630006000011234567890189" }], isError: false, n: 3, none: null };
  assert.deepEqual(redact(input), { content: [{ type: "text", text: "[IBAN masqué]" }], isError: false, n: 3, none: null });
});

test("redact leaves ordinary text and numbers alone", () => {
  for (const text of ["frais 1.2 % par an", "FR0000120271", "solde 1 250,00 EUR", "ACT-01"]) assert.equal(redact(text), text);
});

test("the hook replaces the output only when something was masked", async () => {
  const hook = auditAndRedact(() => {});
  assert.deepEqual(await hook(post("1.2"), "t", opts), {});
  const out = await hook(post("FR7630006000011234567890189"), "t", opts);
  assert.deepEqual(out, { hookSpecificOutput: { hookEventName: "PostToolUse", updatedToolOutput: "[IBAN masqué]" } });
});

test("the journal says what was called, and what was masked, without the secret", async () => {
  const lines: string[] = [];
  await auditAndRedact((l) => lines.push(l))(post("FR7630006000011234567890189"), "t", opts);
  assert.deepEqual(lines, ["outil  mcp__x__y (5 ms)", "masqué mcp__x__y"]);
  assert.ok(!lines.join().includes("FR76"));
});

test("a failed tool is journaled", async () => {
  const lines: string[] = [];
  const failure = { ...base, hook_event_name: "PostToolUseFailure", tool_name: "mcp__x__y", error: "boom" } as HookInput;
  assert.deepEqual(await auditAndRedact((l) => lines.push(l))(failure, "t", opts), {});
  assert.deepEqual(lines, ["échec  mcp__x__y : boom"]);
});

test("other events are ignored", async () => {
  const stop = { ...base, hook_event_name: "Stop", stop_hook_active: false } as HookInput;
  assert.deepEqual(await auditAndRedact(() => {})(stop, undefined, opts), {});
});

test("the masking hook is declared with onFailure block, for PostToolUse and PostToolUseFailure", () => {
  const hooks = auditHooks(() => {});
  assert.equal(hooks?.PostToolUse?.[0]?.onFailure, "block");
  assert.equal(hooks?.PostToolUseFailure?.[0]?.onFailure, "block");
});
