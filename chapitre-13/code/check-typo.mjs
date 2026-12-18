// Shows what the compiler says when an option name is wrong (a typo, or an option that was renamed).
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const tsc = fileURLToPath(new URL("./node_modules/typescript/bin/tsc", import.meta.url));
const file = fileURLToPath(new URL("./_typo.ts", import.meta.url));
writeFileSync(
  file,
  `import { query } from "@anthropic-ai/claude-agent-sdk";
query({ prompt: "x", options: { allowedTool: ["Read"] } });
query({ prompt: "x", options: { permissionMode: "dontask" } });
query({ prompt: "x", options: { maxBudget: 1 } });
`,
);
const r = spawnSync(process.execPath, [tsc, "--noEmit", "--pretty", "false", "-p", "."], { encoding: "utf8" });
rmSync(file);
console.log(r.stdout.trim());
