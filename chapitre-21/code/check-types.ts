import { spawnSync } from "node:child_process";

// Compiles every .ts file of this folder without running it (api-costs.ts included).
const r = spawnSync(process.execPath, ["node_modules/typescript/lib/tsc.js", "--noEmit", "-p", "."], { encoding: "utf8" });
console.log(r.status === 0 ? "tsc : aucune erreur de types (tous les fichiers compilés, api-docs.ts n'est pas exécuté)" : "tsc : ERREURS\n" + r.stdout + r.stderr);
process.exit(r.status ?? 1);
