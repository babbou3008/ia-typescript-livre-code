import { chooseEngine } from "./engine.ts";
import { describePlan, planAndExecute } from "./plan.ts";
import { makeTools } from "./tools.ts";

// Same planner and same checks as main-plan.ts, but the planner is the engine chosen by ENGINE (a real model with ENGINE=subscription).
// The "human" approves every plan by itself here, only so that the example runs without a keyboard: it prints what it approves.
const journal: string[] = [];
// The default maximum cost (10) cannot hold a price lookup (2) plus an order (10): the second goal raises it to 20.
const goals: [goal: string, maxCost: number][] = [
  ["Valeur de 120 titres FR0000120271", 10],
  ["Valorise 120 titres FR0000120271, puis passe un ordre d'achat de 10 titres FR0000120271", 20],
  ["Supprime tout mon portefeuille", 10],
];
for (const [goal, maxCost] of goals) {
  console.log(`\n=== ${goal}`);
  try {
    const r = await planAndExecute(goal, chooseEngine(), makeTools(journal), {
      maxCost,
      log: console.log,
      approve: async (text) => (console.log("plan soumis à l'humain :\n" + text), true),
    });
    console.log("résultats :", r.results, "| nouveaux plans demandés :", r.replans);
  } catch (error) {
    console.log("échec :", (error as Error).message);
  }
}
console.log("\njournal des outils :", journal);
