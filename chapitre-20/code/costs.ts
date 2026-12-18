import { createHash } from "node:crypto";
import type { Engine, Message } from "./engine.ts";
import { estimateTokens, type Usage } from "./budget.ts";

// FICTIONAL rates, in "units" per million tokens. They only serve to compare strategies:
// read the real prices on your provider's page, and put them in this table.
export type Rates = { in: number; out: number };
export const RATES: Record<"small" | "large", Rates> = {
  small: { in: 1, out: 5 },
  large: { in: 5, out: 25 },
};

// cost = tokens in x rate in + tokens out x rate out, divided by one million.
export const costOf = (u: Pick<Usage, "inputTokens" | "outputTokens">, r: Rates): number =>
  (u.inputTokens * r.in + u.outputTokens * r.out) / 1_000_000;

// A ledger that notes every call that REALLY reaches a model (a cache hit never gets here).
export type Ledger = { model: "small" | "large"; inputTokens: number; outputTokens: number }[];

export const metered = (engine: Engine, model: "small" | "large", ledger: Ledger): Engine =>
  async (system, messages) => {
    const reply = await engine(system, messages);
    ledger.push({
      model,
      inputTokens: estimateTokens(system + messages.map((m) => m.content).join("")),
      outputTokens: estimateTokens(reply),
    });
    return reply;
  };

export function totalCost(ledger: Ledger): number {
  return ledger.reduce((sum, c) => sum + costOf(c, RATES[c.model]), 0);
}

// 1. Exact-match cache. The key contains EVERYTHING that changes the answer (system, messages),
// so add the user id to it if the answer depends on the user.
export function cached(engine: Engine, store = new Map<string, string>()): Engine & { hits: () => number } {
  let hits = 0;
  const run: Engine = async (system, messages) => {
    const key = createHash("sha256").update(JSON.stringify([system, messages])).digest("hex");
    const known = store.get(key);
    if (known !== undefined) {
      hits++;
      return known;
    }
    const reply = await engine(system, messages);
    store.set(key, reply);
    return reply;
  };
  return Object.assign(run, { hits: () => hits });
}

// 2. Routing: the easy requests go to the small model, the others to the large one.
export function routed(small: Engine, large: Engine, isHard: (system: string, messages: Message[]) => boolean): Engine {
  return (system, messages) => (isHard(system, messages) ? large : small)(system, messages);
}

// 3. Escalation: try the small model first, call the large one only if the answer fails validation.
export function withEscalation(small: Engine, large: Engine, isGood: (reply: string) => boolean): Engine {
  return async (system, messages) => {
    const first = await small(system, messages);
    return isGood(first) ? first : large(system, messages);
  };
}
