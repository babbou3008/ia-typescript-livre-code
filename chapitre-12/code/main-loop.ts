import { simulated } from "./engine.ts";
import { makeTeam } from "./roster.ts";
import { runTeam, type Budget, defaultBudget } from "./team.ts";

// The writer waits for an analysis; the analyst waits for an outline from the writer. Neither moves.
const blocked = (needs: string, reason: string) => JSON.stringify({ status: "blocked", needs, reason });
const repeat = <T>(item: T, n: number) => Array.from({ length: n }, () => item);
// The supervisor sends the collector first, then keeps alternating between the writer and the analyst.
const decisions = (n: number) => [
  JSON.stringify({ next: "collector", task: "Récupère la performance de décembre" }),
  ...Array.from({ length: n - 1 }, (_, i) =>
    JSON.stringify({ next: i % 2 === 0 ? "writer" : "analyst", task: i % 2 === 0 ? "Rédige le commentaire" : "Fais l'analyse" })),
];

async function attempt(label: string, options: { loopGuard: boolean; budget?: Budget }) {
  const engines = {
    collector: simulated([JSON.stringify({ status: "done", result: { performance: "1.8", period: "décembre" } })]),
    analyst: simulated(repeat(blocked("writer", "il me faut un plan du commentaire pour savoir quoi analyser"), 8)),
    writer: simulated(repeat(blocked("analyst", "il me faut l'analyse avant d'écrire"), 8)),
  };
  const team = makeTeam(engines);
  team.writer.inputs = ["collector"]; // here the writer waits only for the collector: the models will answer for themselves
  const r = await runTeam("Commentaire de performance de décembre", simulated(decisions(8)), team, "writer", options);
  console.log(`${label.padEnd(26)} arrêt : ${r.stopped.padEnd(9)} tours : ${r.notebook.length}  appels : ${String(r.usage.calls).padStart(2)}  caractères : ${r.usage.chars}`);
  return r;
}

console.log("Deux agents se renvoient la tâche :");
await attempt("sans détection de boucle", { loopGuard: false, budget: { ...defaultBudget, maxSteps: 8 } });
await attempt("avec budget de 10 appels", { loopGuard: false, budget: { ...defaultBudget, maxCalls: 10 } });
const guarded = await attempt("avec détection de boucle", { loopGuard: true });
console.log("\nCarnet de l'exécution protégée :");
guarded.notebook.forEach((n, i) => console.log(`  ${i + 1}. ${n.agent} : ${n.note}`));
