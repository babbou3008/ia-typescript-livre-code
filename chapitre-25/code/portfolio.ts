import { z } from "zod";
import { tool } from "./agent.ts";
import { allocation } from "./allocation.ts";
import { cashAt, positionsAt, valuePortfolio } from "./valuation.ts";
import { instruments, flows, prices, transactions } from "./demo-data.ts";

// A tiny stand-in for the portfolio tools of the real project (get_allocation in src/agent/tools.ts). It calls the
// engine of chapters 23 and 24 (valuePortfolio, cashAt, allocation: the same files, copied here) on the same
// demonstration portfolio; it holds no figure of its own. Difference with the project: the weight is returned as a
// percentage ("57.15"), not as a fraction ("0.5715"), so that the model has no conversion to make and the check of
// the numbers can find the figure again.
const DATE = "2026-11-20";

export const getWeights = tool(
  z.object({}),
  'Poids de chaque ligne du portefeuille dans la valeur totale (titres + trésorerie), en pourcentage. Arguments : {}.',
  () => {
    const valuation = valuePortfolio(positionsAt(transactions, DATE), prices, DATE);
    const a = allocation(valuation, cashAt(transactions, flows, DATE), instruments);
    return {
      date: DATE,
      total_eur: a.total.toFixed(2),
      lines: a.byLine.map((w) => ({ label: w.label, value_eur: w.value.toFixed(2), weight_pct: w.weight.mul(100).toFixed(2) })),
    };
  },
);
