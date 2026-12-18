import { simulated } from "./engine.ts";
import { execute, Plan, planAndExecute } from "./plan.ts";
import { makeTools } from "./tools.ts";

const step = (tool: string, args: Record<string, unknown>, saveAs: string) => ({ tool, args, saveAs });
const order = step("send_order", { isin: "FR0000120271", quantity: 10 }, "o");
const price = step("get_price", { isin: "FR0000120271" }, "p");
// Plan 1: the order leaves, then a price lookup fails (unknown ISIN). Plan 2 is the "corrected" plan of the model.
const plan1 = { steps: [order, step("get_price", { isin: "FR0000000000" }, "q")] };
const plan2 = { steps: [order, price] };
const orders = (journal: string[]) => journal.filter((l) => l.startsWith("send_order")).length;

console.log("A. Ancienne conduite : on rejoue le plan 2 en entier après l'échec du plan 1");
const naive: string[] = [];
const naiveTools = makeTools(naive);
try { await execute(Plan.parse(plan1), naiveTools); } catch { /* the failure that triggers the re-plan */ }
await execute(Plan.parse(plan2), naiveTools);
console.log("  ordres partis :", orders(naive));

console.log("\nB. planAndExecute avec mémoire des étapes sensibles");
const journal: string[] = [];
const result = await planAndExecute("Achète 10 titres et donne le cours", simulated([JSON.stringify(plan1), JSON.stringify(plan2), JSON.stringify({ steps: [price] })]), makeTools(journal), {
  approve: async () => true,
  maxCost: 20,
  maxReplans: 2,
  log: (line) => console.log("  " + line.split("\n").join("\n  ")),
});
console.log("  ordres partis :", orders(journal), "| résultat :", result.results);
