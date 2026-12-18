// Runs the TypeScript compiler on every .ts file of this folder and prints a one-line verdict.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const tsc = fileURLToPath(new URL("./node_modules/typescript/bin/tsc", import.meta.url));
const run = (args) => spawnSync(process.execPath, [tsc, ...args], { encoding: "utf8" });
const r = run(["--noEmit", "-p", "."]);
if (r.status === 0) {
  console.log(`${run(["--version"]).stdout.trim()} : aucune erreur de type (watch.ts et les autres fichiers .ts).`);
} else {
  console.log(r.stdout + r.stderr);
  process.exit(1);
}
