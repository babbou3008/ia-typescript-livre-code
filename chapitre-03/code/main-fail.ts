import type { Engine } from "./engine.ts";
import { robust, withRetry } from "./resilient.ts";

const ask = [{ role: "user" as const, content: "Explique le TWR." }];

// An error shaped like the ones an HTTP client raises: it carries a status.
const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

// A fake engine that fails with the given errors, one per call, then answers.
function flaky(errors: unknown[], reply = "Le TWR neutralise les flux."): { engine: Engine; calls: () => number } {
  let calls = 0;
  const engine: Engine = async () => {
    const error = errors[calls++];
    if (error) throw error;
    return reply;
  };
  return { engine, calls: () => calls };
}

// Retry policy used below: 3 calls at most, waits of 40 ms then 80 ms (no randomness, so the output is stable).
const policy = (log: string[]) => ({
  baseDelayMs: 40,
  random: () => 1,
  onRetry: ({ attempt, delayMs, error }: { attempt: number; delayMs: number; error: unknown }) =>
    log.push(`  échec ${attempt} (${(error as Error).message}), nouvel essai dans ${delayMs} ms`),
});

// A. Two temporary failures, then success.
console.log("A. Deux pannes temporaires (503), puis une réponse");
{
  const log: string[] = [];
  const { engine, calls } = flaky([httpError(503), httpError(503)]);
  const start = Date.now();
  const reply = await withRetry(engine, policy(log))("s", ask);
  log.forEach((l) => console.log(l));
  console.log(`  réponse : ${reply} (${calls()} appels, ${Date.now() - start >= 120 ? "attente respectée" : "attente trop courte"})`);
}

// B. A mistake that will repeat: no second try.
console.log("B. Clé refusée (401) : pas de nouvel essai");
{
  const { engine, calls } = flaky([httpError(401), httpError(401)]);
  try {
    await withRetry(engine, { baseDelayMs: 40 })("s", ask);
  } catch (e) {
    console.log(`  ${(e as Error).message} après ${calls()} appel(s)`);
  }
}

// C. The service stays down: we give up after the last attempt.
console.log("C. Panne qui dure : abandon après 3 appels");
{
  const log: string[] = [];
  const { engine, calls } = flaky([httpError(503), httpError(503), httpError(503), httpError(503)]);
  try {
    await withRetry(engine, policy(log))("s", ask);
  } catch (e) {
    log.forEach((l) => console.log(l));
    console.log(`  abandon : ${(e as Error).message} après ${calls()} appels`);
  }
}

// D. A first call that is too slow, then a normal one.
console.log("D. Premier appel trop lent (délai de 50 ms), second normal");
{
  let calls = 0;
  const slowThenFast: Engine = async () => {
    calls++;
    if (calls === 1) await new Promise((r) => setTimeout(r, 300));
    return "Réponse du second appel.";
  };
  const log: string[] = [];
  const reply = await robust(slowThenFast, 50, policy(log))("s", ask);
  log.forEach((l) => console.log(l));
  console.log(`  réponse : ${reply}`);
}
