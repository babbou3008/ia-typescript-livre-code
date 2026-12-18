// Same agent as watch.ts, but every PreToolUse decision of the guard is printed, to observe what the SDK really calls.
import path from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";
import type { HookCallback } from "@anthropic-ai/claude-agent-sdk";
import { fileGuard } from "./guard.ts";
import { watchOptions } from "./options.ts";
import { collect } from "./report.ts";

const OUT = path.resolve("out");
const IN = path.resolve("publications");
const guard = fileGuard({ writeDir: OUT, readDirs: [IN, OUT] });

// Wraps the guard: logs the tool, its input and the verdict, then returns the guard's answer unchanged.
// CRASH=1 makes the guard throw, ON_FAILURE chooses what the SDK does then ("block" by default): this checks the claim of chapter 13.
const traced: HookCallback = async (input, id, ctx) => {
  if (process.env.CRASH === "1" && input.hook_event_name === "PreToolUse") {
    console.log(`[garde] ${input.tool_name} -> le garde plante (exception volontaire)`);
    throw new Error("garde en panne");
  }
  const answer = await guard(input, id, ctx);
  if (input.hook_event_name === "PreToolUse") {
    const specific = "hookSpecificOutput" in answer ? answer.hookSpecificOutput : undefined;
    const verdict = specific && "permissionDecision" in specific ? `REFUSÉ (${specific.permissionDecisionReason})` : "pas d'objection";
    console.log(`[garde] ${input.tool_name} ${JSON.stringify(input.tool_input)}${input.agent_id ? " (sous-agent)" : ""} -> ${verdict}`);
  }
  return answer;
};

const stream = query({
  prompt: process.env.TRACE_PROMPT ??
    "Pour chaque fichier de ./publications, délègue la lecture au sous-agent reader, " +
    "puis écris out/synthese.md (une ligne par publication).",
  options: {
    ...watchOptions({ writeDir: OUT, readDirs: [IN, OUT] }),
    // NO_TOOLS=1 removes the `tools` restriction: this reproduces the first version of the agent, to show what it let through.
    ...(process.env.NO_TOOLS === "1" ? { tools: undefined } : {}),
    // Same options as watch.ts, except the hook: ours wraps the guard to print its decisions.
    hooks: { PreToolUse: [{ hooks: [traced], onFailure: (process.env.ON_FAILURE ?? "block") as "block" | "continue" }] },
  },
});

const outcome = await collect(stream);
console.log(outcome.text);
console.log(`coût estimé : ${outcome.costUsd?.toFixed(4)} $, refus : ${outcome.denials.join(", ") || "aucun"}`);
