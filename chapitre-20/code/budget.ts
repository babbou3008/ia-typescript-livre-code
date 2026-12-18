import { MAX_TOKENS, type Engine, type Message } from "./engine.ts";

// Same shape as the daily usage of PortfolioLab (src/lib/ai/budget.ts).
export type Usage = { requests: number; inputTokens: number; outputTokens: number };
export const emptyUsage = (): Usage => ({ requests: 0, inputTokens: 0, outputTokens: 0 });

// Rough order of magnitude (about 4 characters per token). The API reports the real figures.
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

export function budgetStatus(u: Usage, budget: number) {
  const used = u.inputTokens + u.outputTokens;
  return { used, budget, remaining: Math.max(0, budget - used), exceeded: used >= budget };
}

export class BudgetExceeded extends Error {
  scope: "request" | "day";
  constructor(scope: "request" | "day", needed: number, remaining: number) {
    super(`budget ${scope === "day" ? "du jour" : "de la requête"} insuffisant : ${needed} jetons prévus, ${remaining} restants`);
    this.scope = scope;
  }
}

export type Limits = { perRequest: number; perDay: number };

// Wraps an engine with a ceiling. BEFORE each call it projects the worst case (what is sent plus the longest reply
// allowed) and refuses the call if the request budget or the day budget would be crossed. The worst case is then
// RESERVED in the same synchronous step (no `await` between the check and the reservation), so two concurrent calls
// cannot both read the same "remaining" and both pass. AFTER the call, the reservation is replaced by what was
// really used (estimated here; the API reports exact counts). If the call fails, the reservation is released.
// `margin` multiplies the estimate of what is sent: the 4-characters-per-token rule is an order of magnitude, and
// French text or JSON can cost more tokens. 1 trusts the estimate. A real run (section 20.3) found 1.7 to 2.4 times
// more tokens on four samples, so 1.5 was NOT enough there: measure your own text (section 20.7: exact counts).
export function withBudget(engine: Engine, day: Usage, limits: Limits, reserve = MAX_TOKENS, margin = 1): Engine & { request: Usage } {
  const request = emptyUsage();
  const run: Engine = async (system: string, messages: Message[]) => {
    const input = Math.ceil(estimateTokens(system + messages.map((m) => m.content).join("")) * margin);
    const worstCase = input + reserve;
    for (const [scope, used, limit] of [["request", request, limits.perRequest], ["day", day, limits.perDay]] as const) {
      const { remaining } = budgetStatus(used, limit);
      if (worstCase > remaining) throw new BudgetExceeded(scope, worstCase, remaining);
    }
    for (const u of [request, day]) { // reservation: atomic with the check above
      u.requests++;
      u.inputTokens += input;
      u.outputTokens += reserve;
    }
    try {
      const reply = await engine(system, messages);
      const output = estimateTokens(reply);
      for (const u of [request, day]) u.outputTokens += output - reserve; // the reply was shorter than the worst case
      return reply;
    } catch (error) {
      for (const u of [request, day]) {
        u.requests--;
        u.inputTokens -= input;
        u.outputTokens -= reserve;
      }
      throw error;
    }
  };
  return Object.assign(run, { request });
}
