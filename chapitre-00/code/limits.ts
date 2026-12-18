import { spawnSync } from "node:child_process";

// Runs each faulty file with this same Node and prints the error line, without the machine-specific path.
for (const file of ["bad-import.ts", "enum-demo.ts"]) {
  const run = spawnSync(process.execPath, [file], { encoding: "utf8" });
  const line = run.stderr.split("\n").find((l) => /Error/.test(l) && !l.startsWith("    at"));
  console.log(`node ${file}\n  code de sortie ${run.status}\n  ${line?.trim()}`);
}
