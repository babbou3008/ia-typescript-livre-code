import { spawnSync } from "node:child_process";
import { chooseEngine } from "./engine.ts";
import { isRecentEnough } from "./versions.ts";

// Checks the installation. It calls no model and sends nothing anywhere except to Ollama on this machine.
const MIN_NODE: [number, number] = [22, 18];

// 1. Node: is it recent enough to run .ts files directly?
const recent = isRecentEnough(process.versions.node, MIN_NODE);
console.log(`Node ${process.versions.node} : ${recent ? "ok" : `trop ancien (il faut ${MIN_NODE.join(".")} ou plus)`}`);

// 2. The simulation: it needs nothing, so it must always work.
const engine = chooseEngine(["Bonjour, la simulation répond."]);
console.log("Moteur choisi (variable ENGINE) :", process.env.ENGINE ?? "simulated (par défaut)");
if (!process.env.ENGINE) console.log("Réponse de la simulation :", await engine("Tu es un test.", [{ role: "user", content: "Bonjour" }]));

// 3. Subscription engine: is the claude program found? (--version does not call any model)
const claude = spawnSync(process.env.CLAUDE_BIN ?? "claude", ["--version"], { encoding: "utf8", windowsHide: true });
console.log("Abonnement (claude) :", claude.error ? "programme introuvable" : claude.stdout.trim());

// 4. API engine: is a key set (we never print it), is the SDK installed?
const hasKey = Boolean(process.env.ANTHROPIC_API_KEY);
const hasSdk = await import("@anthropic-ai/sdk").then(() => true, () => false);
console.log(`API : clé ${hasKey ? "présente" : "absente"}, SDK ${hasSdk ? "installé" : "non installé"}`);

// 5. Ollama: does it answer on this machine, and which models does it hold?
try {
  const res = await fetch("http://127.0.0.1:11434/api/tags", { signal: AbortSignal.timeout(2000) });
  const { models } = (await res.json()) as { models: { name: string }[] };
  console.log("Ollama : joignable, modèles :", models.map((m) => m.name).join(", ") || "aucun");
} catch {
  console.log("Ollama : non joignable (pas lancé, ou pas installé)");
}
