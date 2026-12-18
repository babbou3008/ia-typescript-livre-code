// Shows what the compiler says about three mistakes in the new APIs of this chapter.
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const tsc = fileURLToPath(new URL("./node_modules/typescript/bin/tsc", import.meta.url));
const file = fileURLToPath(new URL("./_typo.ts", import.meta.url));
writeFileSync(
  file,
  `import { query, tool, type CanUseTool, type HookCallback } from "@anthropic-ai/claude-agent-sdk";
const policy: CanUseTool = async () => ({ behavior: "allowed" });
const hook: HookCallback = async () => ({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "block" } });
const bad = tool("t", "d", { code: "string" }, async () => ({ content: [] }));
query({ prompt: "x", options: { resume: 42 } });
`,
);
const r = spawnSync(process.execPath, [tsc, "--noEmit", "--pretty", "false", "-p", "."], { encoding: "utf8" });
rmSync(file);
// Keep only the first line of each error: the full messages are very long.
console.log(r.stdout.split("\n").filter((l) => l.startsWith("_typo.ts")).map((l) => l.slice(0, 230)).join("\n"));
