import { simulated } from "./engine.ts";
import { describePlan, planAndExecute, Plan } from "./plan.ts";
import { makeTools } from "./tools.ts";

const tools = makeTools();
const plan1 = {
  steps: [
    { tool: "get_price", args: { isin: "FR0000120271" }, saveAs: "p" },
    { tool: "multiply", args: { a: "$p", b: "120" }, saveAs: "total" },
  ],
};
console.log(describePlan(Plan.parse(plan1), tools));
const ok = await planAndExecute("Valeur de 120 titres FR0000120271", simulated([JSON.stringify(plan1)]), tools, { log: console.log });
console.log("total :", ok.results.total, "| nouveaux plans demandés :", ok.replans);

// A well formed plan whose step fails at run time (unknown ISIN): the planner is asked again.
const wrong = { steps: [{ tool: "get_price", args: { isin: "FR0000000000" }, saveAs: "p" }] };
const fixed = { steps: [{ tool: "get_price", args: { isin: "FR0000120271" }, saveAs: "p" }] };
const retried = await planAndExecute("Cours de TotalEnergies", simulated([JSON.stringify(wrong), JSON.stringify(fixed)]), tools, { log: console.log });
console.log("résultat :", retried.results, "| nouveaux plans demandés :", retried.replans);
