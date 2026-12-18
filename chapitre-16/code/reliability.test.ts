import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import type { Engine, Message } from "./engine.ts";
import { simulated } from "./engine.ts";
import { EngineError, isTransient, withFallback, withRetry, withTimeout } from "./resilience.ts";
import { generate, looksTruncated, numbersIn, ungroundedNumbers, withoutDates } from "./generate.ts";
import { WEEK, safeComment, sourceText } from "./facts.ts";
import { comment } from "./pipeline.ts";
import { Metrics } from "./metrics.ts";
import { Clock, scripted } from "./faults.ts";
import { Ledger, lossyLink, submit, submitNaive } from "./orders.ts";

const GOOD = '{"comment":"Au 20/11/2026, le portefeuille vaut 9 747,00 €, en hausse de 2,60 % sur la semaine, soit 1,10 % de mieux que l\'indice."}';
const INVENTED = '{"comment":"Le portefeuille progresse de 3,40 % sur la semaine, bien mieux que l\'indice."}';
const fail = (status: number) => ({ fail: new EngineError(`erreur ${status}`, status) });
const sleeps: number[] = [];
const retry = { sleep: async (ms: number) => { sleeps.push(ms); }, random: () => 1 };

function recorder(inner: Engine) {
  const seen: Message[][] = [];
  const engine: Engine = async (system, messages) => {
    seen.push([...messages]);
    return inner(system, messages);
  };
  return { engine, seen };
}

// --- service failures

test("only timeouts, rate limits and server errors are transient", () => {
  assert.equal(isTransient(new EngineError("x", 503)), true);
  assert.equal(isTransient(new EngineError("x", 429)), true);
  assert.equal(isTransient(new EngineError("x", 408)), true);
  assert.equal(isTransient(new EngineError("x", 401)), false);
  assert.equal(isTransient(new EngineError("x", 400)), false);
  assert.equal(isTransient(new Error("bug")), false);
});

// Errors shaped like the ones real engines throw. None of them is an EngineError.
// Same shape as Anthropic.APIError (name, numeric `status`); APIConnectionError has status undefined and a `cause`.
const apiError = (status: number | undefined, name = "APIError", cause?: unknown) =>
  Object.assign(new Error(status ? `${status} erreur` : "Connection error."), { name, status, cause });
const networkError = (code: string) => new TypeError("fetch failed", { cause: Object.assign(new Error(code), { code }) });

test("real errors are recognised by their fields, not by their class", () => {
  assert.equal(isTransient(apiError(429, "RateLimitError")), true);
  assert.equal(isTransient(apiError(529, "OverloadedError")), true);
  assert.equal(isTransient(apiError(500, "InternalServerError")), true);
  assert.equal(isTransient(apiError(401, "AuthenticationError")), false);
  assert.equal(isTransient(apiError(400, "BadRequestError")), false);
  assert.equal(isTransient(Object.assign(new Error("x"), { statusCode: 503 })), true); // other HTTP clients
  assert.equal(isTransient(Object.assign(new Error("x"), { response: { status: 503 } })), false); // not looked for: say so
});

test("a network failure without status is transient, a user abort is not", () => {
  assert.equal(isTransient(apiError(undefined, "APIConnectionError", networkError("ECONNREFUSED"))), true);
  assert.equal(isTransient(apiError(undefined, "APIConnectionTimeoutError")), true);
  assert.equal(isTransient(networkError("ECONNRESET")), true);
  assert.equal(isTransient(new DOMException("The operation was aborted due to timeout", "TimeoutError")), true);
  assert.equal(isTransient(apiError(undefined, "APIUserAbortError")), false);
  assert.equal(isTransient(new DOMException("aborted", "AbortError")), false);
});

test("the text error of the Ollama engine of chapter 2 keeps its status", () => {
  assert.equal(isTransient(new Error("Ollama 503 : est-il lancé, le modèle téléchargé ?")), true);
  assert.equal(isTransient(new Error("Ollama 404 : est-il lancé, le modèle téléchargé ?")), false);
  assert.equal(isTransient(new Error("claude introuvable : spawn claude ENOENT")), false);
});

test("withRetry retries a realistic 429 and a refused connection, but not a 401", async () => {
  sleeps.length = 0;
  const engine = withRetry(scripted([{ fail: apiError(429, "RateLimitError") }, { fail: networkError("ECONNREFUSED") }, "ok"]), retry);
  assert.equal(await engine("", []), "ok");
  assert.deepEqual(sleeps, [500, 1000]);
  sleeps.length = 0;
  await assert.rejects(withRetry(scripted([{ fail: apiError(401, "AuthenticationError") }, "ok"]), retry)("", []), /401/);
  assert.deepEqual(sleeps, []);
});

test("retries a transient error with a doubling wait", async () => {
  sleeps.length = 0;
  const engine = withRetry(scripted([fail(503), fail(429), "ok"]), retry);
  assert.equal(await engine("", []), "ok");
  assert.deepEqual(sleeps, [500, 1000]);
});

test("does not retry a refused key", async () => {
  sleeps.length = 0;
  const engine = withRetry(scripted([fail(401), "ok"]), retry);
  await assert.rejects(engine("", []), /erreur 401/);
  assert.deepEqual(sleeps, []);
});

test("gives up after the allowed retries", async () => {
  const engine = withRetry(scripted([fail(503), fail(503), fail(503)]), { ...retry, retries: 2 });
  await assert.rejects(engine("", []), /erreur 503/);
});

test("a slow call ends with a timeout error that can be retried", async () => {
  const slow: Engine = () => new Promise((resolve) => setTimeout(() => resolve("late"), 200));
  await assert.rejects(withTimeout(slow, 20)("", []), (e: unknown) => e instanceof EngineError && e.status === 408);
  assert.equal(await withTimeout(async () => "fast", 20)("", []), "fast");
});

test("the backup model takes over when the main one fails", async () => {
  const engine = withFallback(scripted([fail(503)]), simulated(["secours"]));
  assert.equal(await engine("", []), "secours");
});

// --- bad replies

test("recognises a reply cut in the middle", () => {
  assert.equal(looksTruncated('{"comment":"Au 20/11'), true);
  assert.equal(looksTruncated('{"a":{"b":1},"c":'), true);
  assert.equal(looksTruncated(GOOD), false);
  assert.equal(looksTruncated("Pas de JSON ici"), false);
  assert.equal(looksTruncated('{"comment":"un guillemet \\" et une accolade }"}'), false);
});

test("a truncated reply is asked again, and the model is told why", async () => {
  const { engine, seen } = recorder(simulated([GOOD.slice(0, 50), GOOD]));
  const r = await generate({ engine, system: "", input: "x", schema: z.object({ comment: z.string() }) });
  assert.equal(r.ok, true);
  assert.match(seen[1].at(-1)!.content, /coupée/);
  assert.equal(seen[1].at(-2)!.content, GOOD.slice(0, 50));    // the refused reply is sent back
});

test("reads French numbers and ignores dates glued to amounts", () => {
  assert.deepEqual(numbersIn("9 747,00 € au 20/11/2026"), [9747, 20, 11, 2026]);
  assert.deepEqual(numbersIn("2026 9\u202f747,5"), [2026, 9747.5]);
});

test("an invented figure is refused, a figure from the data is accepted", () => {
  const source = sourceText(WEEK);
  assert.deepEqual(ungroundedNumbers("Hausse de 3,4 % à 9 747 €", source), [3.4]);
  assert.deepEqual(ungroundedNumbers("Hausse de 2,6 % à 9 747 €, écart de 1,1", source), []);
});

test("numbers that only appear inside the dates of the source are not 'known' (20, 16, 11, 2026)", () => {
  const source = sourceText(WEEK);                         // contains 16/11/2026 and 20/11/2026
  assert.deepEqual(ungroundedNumbers("Une hausse de 11 % sur la semaine", source), [11]);
  assert.deepEqual(ungroundedNumbers("Le portefeuille gagne 20 % et bat l'indice de 16 %", source), [20, 16]);
  assert.deepEqual(ungroundedNumbers("à 2 026 €", source), [2026]);
  assert.equal(withoutDates("du 16 au 20 novembre 2026, le 20/11/2026 (2026-11-20)").replace(/\s+/g, ""), "du,le()");
  // Only real dates are removed: a fraction or a day/month that does not exist is a number to check.
  assert.deepEqual(ungroundedNumbers("Gain de 49/50 du portefeuille", source), [49, 50]);
  assert.deepEqual(ungroundedNumbers("Valeur 12/99", source), [12, 99]);
  assert.deepEqual(ungroundedNumbers("Le 99 mars 2026, hausse de 2,6 %", source), [99]);
  assert.deepEqual(ungroundedNumbers("Du 16 au 20 novembre 2026, hausse de 2,6 %", source), []);   // a date written in the answer is not checked
});

test("KNOWN LIMIT: right figures in a wrong sentence pass the check", () => {
  const source = sourceText(WEEK);
  assert.deepEqual(ungroundedNumbers("Le portefeuille recule de 2,60 % sur la semaine, alors que l'indice progresse de 1,50 %.", source), []);
});

test("KNOWN LIMIT: two exact figures swapped between portfolio and index pass the check", () => {
  const source = sourceText(WEEK);
  assert.deepEqual(ungroundedNumbers("Le portefeuille progresse de 1,50 % contre 2,60 % pour l'indice.", source), []);
});

test("stops after maxAttempts and says why, without throwing", async () => {
  const engine = simulated(["non", "non", "non"]);
  const r = await generate({ engine, system: "", input: "x", schema: z.object({ comment: z.string() }) });
  assert.deepEqual(r, { ok: false, reason: "unreadable (pas de JSON)", attempts: 3 });
});

// --- the whole pipeline

test("a persistent invention ends with the text written by the code", async () => {
  const r = await comment(WEEK, { primary: simulated([INVENTED, INVENTED, INVENTED]) });
  assert.equal(r.origin, "code");
  assert.equal(r.text, safeComment(WEEK));
  assert.deepEqual(ungroundedNumbers(r.text, sourceText(WEEK)), []);   // the fallback itself obeys the rule
});

test("an unreachable service ends with the text written by the code", async () => {
  const r = await comment(WEEK, { primary: scripted([fail(503), fail(503), fail(503), fail(503)]), retry });
  assert.equal(r.origin, "code");
  assert.match(r.why!, /service indisponible/);
});

test("the backup answers when the main model is down", async () => {
  const metrics = new Metrics();
  const r = await comment(WEEK, {
    primary: scripted([fail(503), fail(503), fail(503), fail(503)]),
    backup: simulated([GOOD]),
    retry, metrics,
  });
  assert.equal(r.origin, "model");
  assert.equal(metrics.backups, 1);
  assert.equal(metrics.retries, 3);
});

test("the metrics count what happened", async () => {
  const clock = new Clock();
  const metrics = new Metrics();
  const run = (steps: Parameters<typeof scripted>[0]) =>
    comment(WEEK, { primary: scripted(steps, clock), retry, metrics, now: clock.now });
  await run([GOOD]);
  await run([INVENTED, GOOD]);
  await run([INVENTED, INVENTED, INVENTED]);
  assert.equal(metrics.requests, 3);
  assert.equal(metrics.firstTry, 1);
  assert.equal(metrics.codeAnswers, 1);
  assert.equal(metrics.failures.ungrounded, 4);
});

test("nearest-rank percentile", () => {
  const m = new Metrics();
  m.durations = [5, 1, 4, 2, 3, 10, 9, 8, 7, 6];
  assert.equal(m.percentile(50), 5);
  assert.equal(m.percentile(95), 10);
  assert.equal(m.percentile(100), 10);
  assert.equal(new Metrics().percentile(50), 0);
});

// --- idempotence

test("retrying without a stable key places the order twice", async () => {
  const ledger = new Ledger();
  await submitNaive(lossyLink(ledger, true, 1), { isin: "FR0000120271", quantity: 10 });
  assert.equal(ledger.orders.length, 2);
});

test("retrying with the key of the intention places the order once", async () => {
  const ledger = new Ledger();
  const result = await submit(lossyLink(ledger, true, 2), { key: "order-2026-11-20-001", isin: "FR0000120271", quantity: 10 });
  assert.equal(ledger.orders.length, 1);
  assert.equal(result.duplicate, true);
});

test("a server that ignores the key cannot protect you", async () => {
  const ledger = new Ledger();
  await submit(lossyLink(ledger, false, 1), { key: "order-001", isin: "FR0000120271", quantity: 10 });
  assert.equal(ledger.orders.length, 2);
});

