import path from "node:path";
import type { HookInput } from "@anthropic-ai/claude-agent-sdk";
import { fileGuard } from "./guard.ts";

const cwd = path.resolve(".");
const guard = fileGuard({ writeDir: path.join(cwd, "out"), readDirs: [path.join(cwd, "publications"), path.join(cwd, "out")] });

// The fields shared by every hook input; the values do not matter for this guard.
const preToolUse = (tool_name: string, tool_input: object): HookInput => ({
  hook_event_name: "PreToolUse",
  session_id: "demo",
  transcript_path: "",
  cwd,
  tool_name,
  tool_input,
  tool_use_id: "toolu_demo",
});

const cases: [label: string, input: HookInput][] = [
  ["Write out/synthese.md", preToolUse("Write", { file_path: path.join(cwd, "out", "synthese.md"), content: "x" })],
  ["Write out/../secret.txt", preToolUse("Write", { file_path: cwd + path.sep + "out" + path.sep + ".." + path.sep + "secret.txt", content: "x" })],
  ["Write out-copie/a.md (préfixe piégé)", preToolUse("Write", { file_path: path.join(cwd, "out-copie", "a.md"), content: "x" })],
  ["Edit sans chemin", preToolUse("Edit", { old_string: "a", new_string: "b" })],
  ["Read publications/a.md", preToolUse("Read", { file_path: path.join(cwd, "publications", "a.md") })],
  ["Read ../.ssh/id_rsa (hors des dossiers)", preToolUse("Read", { file_path: path.join(cwd, "..", ".ssh", "id_rsa") })],
  ["Grep sans dossier (défaut : le cwd)", preToolUse("Grep", { pattern: "secret" })],
  ["Glob ../** depuis publications/", preToolUse("Glob", { pattern: "../**", path: path.join(cwd, "publications") })],
];

for (const [label, input] of cases) {
  const out = await guard(input, "toolu_demo", { signal: new AbortController().signal });
  const specific = "hookSpecificOutput" in out ? out.hookSpecificOutput : undefined;
  const verdict = specific && "permissionDecision" in specific ? `REFUSÉ (${specific.permissionDecisionReason})` : "pas d'objection";
  console.log(`${label.padEnd(40)} -> ${verdict}`);
}
