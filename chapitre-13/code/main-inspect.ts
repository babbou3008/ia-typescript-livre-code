import { readFileSync } from "node:fs";
import { BUILTIN_TOOL_NAMES, HOOK_EVENTS, LEGACY_TOOL_NAME_ALIASES } from "@anthropic-ai/claude-agent-sdk";

const pkg = JSON.parse(readFileSync("node_modules/@anthropic-ai/claude-agent-sdk/package.json", "utf8"));
console.log(`version installée : ${pkg.version}`);

// The names we pass to allowedTools / tools must exist in the package we installed.
const wanted = ["Agent", "Read", "Glob", "Grep", "Write", "Edit", "Bash", "Task"];
const known = (name: string) => (BUILTIN_TOOL_NAMES as readonly string[]).includes(name);
console.log("outils intégrés :", wanted.filter(known).join(", "));
console.log("absents de la liste :", wanted.filter((n) => !known(n)).join(", "), `(ancien nom accepté : Task -> ${LEGACY_TOOL_NAME_ALIASES.Task})`);
console.log(`évènements de hook : ${HOOK_EVENTS.length}`);
