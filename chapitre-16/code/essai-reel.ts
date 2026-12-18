// Real-model trial: ENGINE=subscription node essai-reel.ts
// Part 1: ten requests with the real model and the real clock. Part 2: a real login failure. Part 3: a real timeout.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chooseEngine } from "./engine.ts";
import { WEEK } from "./facts.ts";
import { Metrics } from "./metrics.ts";
import { comment } from "./pipeline.ts";

const real = chooseEngine();
const log = (line: string) => console.log(line);

console.log("== Partie 1 : dix requêtes avec le vrai modèle");
const metrics = new Metrics();
for (let i = 1; i <= 10; i++) {
  const t0 = Date.now();
  const r = await comment(WEEK, { primary: real, timeoutMs: 120_000, metrics, log });
  console.log(`requête ${i} : ${r.origin}, ${r.attempts} réponse(s), ${Date.now() - t0} ms${r.why ? ` (${r.why})` : ""}\n  ${r.text}`);
}
console.log("\n" + metrics.report());

console.log("\n== Partie 2 : connexion refusée (dossier de configuration Claude vide, donc non connecté)");
const saved = process.env.CLAUDE_CONFIG_DIR;
process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmpdir(), "claude-vide-"));
const noLogin = await comment(WEEK, { primary: real, timeoutMs: 120_000, retry: { sleep: async () => {} }, log });
if (saved === undefined) delete process.env.CLAUDE_CONFIG_DIR;
else process.env.CLAUDE_CONFIG_DIR = saved;
console.log(`origine : ${noLogin.origin}, raison : ${noLogin.why}\n  ${noLogin.text}`);

console.log("\n== Partie 3 : temps limite de 1 500 ms, un seul réessai");
const slow = await comment(WEEK, { primary: real, timeoutMs: 1500, retry: { retries: 1, sleep: async () => {} }, log });
console.log(`origine : ${slow.origin}, raison : ${slow.why}\n  ${slow.text}`);
