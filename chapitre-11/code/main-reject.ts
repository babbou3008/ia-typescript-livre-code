import { simulated } from "./engine.ts";
import { PlanDeclined, planAndExecute } from "./plan.ts";
import { makeTools } from "./tools.ts";

const json = JSON.stringify;
const journal: string[] = [];
const tools = makeTools(journal);
// An invented tool, a reference to nothing, an order of 1000 shares.
const dangerous = {
  steps: [
    { tool: "get_price", args: { isin: "FR0000120271" }, saveAs: "p" },
    { tool: "delete_portfolio", args: { name: "principal" }, saveAs: "x" },
    { tool: "multiply", args: { a: "$cours", b: "120" }, saveAs: "v" },
    { tool: "send_order", args: { isin: "FR0000120271", quantity: 1000 }, saveAs: "o" },
  ],
};
const safe = {
  steps: [
    { tool: "get_price", args: { isin: "FR0000120271" }, saveAs: "p" },
    { tool: "multiply", args: { a: "$p", b: "120" }, saveAs: "v" },
  ],
};
const result = await planAndExecute("Valeur de 120 titres FR0000120271", simulated([json(dangerous), json(safe)]), tools, { log: console.log });
console.log("Exécuté :", journal, "| résultat :", result.results);

// A valid plan with an order: a human must approve it.
const orderJournal: string[] = [];
const order = { steps: [{ tool: "send_order", args: { isin: "FR0000120271", quantity: 10 }, saveAs: "o" }] };
try {
  await planAndExecute("Achète 10 titres FR0000120271", simulated([json(order)]), makeTools(orderJournal), {
    approve: async (text) => (console.log("\nL'humain lit :\n" + text + "\nL'humain répond : non"), false),
  });
} catch (error) {
  if (!(error instanceof PlanDeclined)) throw error;
  console.log(error.message, "| exécuté :", orderJournal);
}
