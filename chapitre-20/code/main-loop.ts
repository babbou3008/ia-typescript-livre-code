import type { Engine } from "./engine.ts";
import { agent } from "./agent.ts";
import { tools } from "./tools.ts";
import { BudgetExceeded, budgetStatus, emptyUsage, withBudget, type Limits, type Usage } from "./budget.ts";
import { RATES, costOf } from "./costs.ts";

// A model that never decides to answer: it checks the price again and again.
const looping: Engine = async () =>
  'Je revérifie le cours par prudence avant de répondre. {"type":"tool","name":"get_price","args":{"isin":"FR0000120271"}}';

async function run(label: string, limits: Limits, day: Usage) {
  const { perRequest } = limits;
  const guarded = withBudget(looping, day, limits);
  let turns = 0;
  const log = (line: string) => {
    turns++;
    if (turns <= 3 || turns % 10 === 0) console.log(`  tour ${String(turns).padStart(2)} : ${budgetStatus(guarded.request, perRequest).used} jetons utilisés`);
  };
  console.log(label);
  try {
    await agent("Quel est le cours de FR0000120271 ?", guarded, tools, { maxTurns: 50, log });
  } catch (error) {
    if (error instanceof BudgetExceeded) console.log(`  COUPÉ PAR LE BUDGET : ${error.message}`);
    else if (error instanceof Error && /pas de réponse après/.test(error.message)) console.log(`  COUPÉ PAR LE NOMBRE DE TOURS : ${error.message}`);
    else throw error;
  }
  const u = guarded.request;
  console.log(`  bilan : ${u.requests} appels, ${u.inputTokens} jetons en entrée, ${u.outputTokens} en sortie, coût ${costOf(u, RATES.large).toFixed(5)} u (tarif fictif)\n`);
}

const NO_LIMIT = 100_000_000;
await run("Avec le seul plafond de tours (50) : aucun budget en jetons", { perRequest: NO_LIMIT, perDay: NO_LIMIT }, emptyUsage());
await run("Avec un budget de 6 000 jetons par requête :", { perRequest: 6_000, perDay: NO_LIMIT }, emptyUsage());
