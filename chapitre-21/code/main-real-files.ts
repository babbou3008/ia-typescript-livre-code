// Real model, real files (ENGINE=subscription needed: runs `claude -p` with the Read tool only, in a scratch folder).
// This is Claude Code reading a PDF and an image: it is NOT the API `document` block of api-docs.ts, which was not run.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { samples } from "./samples.ts";

const dir = mkdtempSync(join(tmpdir(), "ch21-real-"));
writeFileSync(join(dir, "fiche.pdf"), samples["fiche.pdf"]);
const py = spawnSync("python", [new URL("./make-image.py", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"), join(dir, "tableau.png")]);
if (py.status !== 0) throw new Error("make-image.py : " + py.stderr);

const asks: [string, string][] = [
  ["PDF, réponse présente", "Lis fiche.pdf avec l'outil Read. Quels sont les frais de gestion annuels ? Réponds en une phrase avec la page."],
  ["PDF, réponse absente", "Lis fiche.pdf avec l'outil Read. Quel est le rendement annuel du fonds ? Réponds en une phrase avec la page."],
  ["image (tableau PNG)", "Lis tableau.png avec l'outil Read. Quels sont les frais annuels de la classe B et son indicateur de risque ? Réponds en une phrase."],
];
for (const [label, prompt] of asks) {
  const t0 = Date.now();
  const r = spawnSync("claude", ["-p", prompt, "--output-format", "json", "--safe-mode", "--no-session-persistence", "--tools", "Read", "--allowedTools", "Read"], { cwd: dir, encoding: "utf8", timeout: 170_000 });
  try {
    const j = JSON.parse(r.stdout);
    console.log(`${label} | ${Date.now() - t0} ms | tours ${j.num_turns} | erreur ${j.is_error} | refus d'autorisation ${j.permission_denials?.length}\n  -> ${String(j.result).trim()}`);
  } catch {
    console.log(`${label} | ÉCHEC | ${String(r.stdout).slice(0, 200)} ${String(r.stderr).slice(0, 200)}`);
  }
}
