// Real token counts (ENGINE=subscription): compares our estimate (characters / 4) with the usage reported by `claude -p`.
// The reported input includes a fixed overhead that Claude Code adds (hence the DIFFERENCES between prompts of different sizes).
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { estimateTokens } from "./budget.ts";

type Usage = { input_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number; output_tokens: number };
const call = (system: string, prompt: string) =>
  new Promise<{ result: string; usage: Usage }>((resolve, reject) => {
    const p = spawn("claude", ["-p", "Réponds à la conversation.", "--output-format", "json", "--system-prompt", system, "--tools", "", "--safe-mode", "--no-session-persistence"], { windowsHide: true, cwd: tmpdir() });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("close", () => { try { resolve(JSON.parse(out)); } catch { reject(new Error("illisible : " + out.slice(0, 200))); } });
    p.stdin.end(`[user]\n${prompt}`);
  });

const prose = readFileSync("../chapitre.tpl.md", "utf8").replace(/\s+/g, " ");
const json = JSON.stringify(Array.from({ length: 60 }, (_, i) => ({ isin: `FR00001${20000 + i * 37}`, qty: i + 1, price: (50 + i * 1.37).toFixed(2) })));
const digits = Array.from({ length: 800 }, (_, i) => String(1000 + ((i * 7919) % 9000))).join(" ");

const SYSTEM = "Tu réponds uniquement par le mot OK.";
const cases: [string, string][] = [
  ["base (aucun texte)", "Dis OK."],
  ["base, 2e essai", "Dis OK."],
  ["prose française 1 000 car.", "Texte : " + prose.slice(0, 1000)],
  ["prose française 4 000 car.", "Texte : " + prose.slice(0, 4000)],
  ["JSON 3 000 car.", "Texte : " + json.slice(0, 4000)],
  ["nombres 4 000 car.", "Texte : " + digits.slice(0, 4000)],
];
console.log("cas | caractères envoyés | estimation (car./4) | jetons d'entrée rapportés (entrée + cache créé + cache lu) | sortie");
for (const [label, prompt] of cases) {
  const r = await call(SYSTEM, prompt);
  const u = r.usage;
  const total = u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens;
  console.log(`${label} | ${prompt.length + SYSTEM.length} | ${estimateTokens(SYSTEM + prompt)} | ${total} | ${u.output_tokens}`);
}
