import { rmSync } from "node:fs";
import { simulated, type Engine } from "./engine.ts";
import { answerWithMemory, FactStore, render, rememberFrom, type Outcome } from "./memory.ts";

const FILE = "memory.json";
rmSync(FILE, { force: true });
let clock = Date.parse("2026-11-16T09:00:00Z");
const opts = { file: FILE, now: () => clock };
const DAY = 86_400_000;

const show = (o: Outcome) => {
  if (o.result === "rejected") return console.log(`  refusé : ${o.reason}`);
  const what = render(o.fact);
  if (o.result === "known") return console.log(`  déjà connu : ${what}`);
  console.log(`  à confirmer n°${o.fact.id} : ${what}${o.replaces ? ` (remplacerait : ${render(o.replaces)})` : ""}`);
};

console.log("== Session 1 (16/11/2026) ==");
const message = "Je préfère un rapport trimestriel. Je suis plutôt prudent, et les fonds actions européens m'intéressent.";
const extractor = simulated([JSON.stringify({ facts: [
  { key: "report_frequency", value: "trimestriel", evidence: "Je préfère un rapport trimestriel" },
  { key: "risk_profile", value: "prudent", evidence: "Je suis plutôt prudent" },
  { key: "interest", value: "fonds actions européens", evidence: "les fonds actions européens m'intéressent" },
] })]);
const store = new FactStore(opts);
(await rememberFrom(message, extractor, store)).forEach(show);
console.log("  l'utilisateur confirme les n°1 et n°2, et refuse le n°3");
store.confirm(1);
store.confirm(2);
store.forget(3);

console.log("\n== Session 2 (17/11/2026), après un redémarrage ==");
clock += DAY;
const reloaded = new FactStore(opts); // reads memory.json
console.log("  faits chargés :", reloaded.active().map(render));
let sent = "";
const spy: Engine = async (system) => ((sent = system), "(réponse)");
await answerWithMemory("Quel fonds me conseillez-vous ?", spy, reloaded, "Tu es l'assistant de PortfolioLab.");
console.log("  consigne envoyée au modèle :\n" + sent.split("\n").slice(0, 4).map((l) => "    " + l.slice(0, 90)).join("\n"));

console.log("\n== Session 3 : un fait en contredit un autre ==");
clock += 30 * DAY;
const next = "Finalement, je suis plutôt dynamique maintenant.";
const e2 = simulated([JSON.stringify({ facts: [{ key: "risk_profile", value: "dynamique", evidence: "je suis plutôt dynamique" }] })]);
const [outcome] = await rememberFrom(next, e2, reloaded);
show(outcome);
if (outcome.result === "pending") reloaded.confirm(outcome.fact.id);
console.log("  après confirmation :", reloaded.active().map(render));

console.log("\n== Oubli ==");
reloaded.forgetAll();
console.log("  faits restants :", reloaded.list().length);
