import { test } from "node:test";
import assert from "node:assert/strict";
import type { Engine, Message } from "./engine.ts";
import { delayFor, EngineTimeoutError, isTransient, robust, withRetry, withTimeout } from "./resilient.ts";

const ask: Message[] = [{ role: "user", content: "Explique le TWR." }];
const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

// A fake engine that fails with the given errors (one per call), then answers "ok".
function flaky(errors: unknown[]) {
  const state = { calls: 0 };
  const engine: Engine = async () => {
    const error = errors[state.calls++];
    if (error) throw error;
    return "ok";
  };
  return { engine, state };
}

// A sleep that does not wait: it only notes how long it was asked to wait.
function fakeSleep() {
  const waited: number[] = [];
  return { waited, sleep: async (ms: number) => void waited.push(ms) };
}

test("a temporary failure is retried, with a wait that doubles", async () => {
  const { engine, state } = flaky([httpError(503), httpError(429)]);
  const { waited, sleep } = fakeSleep();
  const reply = await withRetry(engine, { baseDelayMs: 100, random: () => 1, sleep })("s", ask);
  assert.equal(reply, "ok");
  assert.equal(state.calls, 3);
  assert.deepEqual(waited, [100, 200]);
});

test("the last error is thrown after the allowed number of calls", async () => {
  const { engine, state } = flaky([httpError(503), httpError(503), httpError(503), httpError(503)]);
  const { waited, sleep } = fakeSleep();
  await assert.rejects(withRetry(engine, { attempts: 3, sleep })("s", ask), /HTTP 503/);
  assert.equal(state.calls, 3);
  assert.equal(waited.length, 2); // no wait after the last failure
});

test("a mistake that will repeat is not retried (400, 401, 403, unknown engine)", async () => {
  for (const error of [httpError(400), httpError(401), httpError(403), new Error("ENGINE inconnu : x")]) {
    const { engine, state } = flaky([error, error]);
    await assert.rejects(withRetry(engine, { sleep: async () => {} })("s", ask));
    assert.equal(state.calls, 1);
  }
});

test("the wait is capped, and the jitter keeps it between half and the whole", () => {
  assert.equal(delayFor(1, 500, 8000, () => 1), 500);
  assert.equal(delayFor(4, 500, 8000, () => 1), 4000);
  assert.equal(delayFor(10, 500, 8000, () => 1), 8000); // capped
  assert.equal(delayFor(3, 500, 8000, () => 0), 1000); // half of 2000
});

test("onRetry is told about each failure", async () => {
  const seen: { attempt: number; delayMs: number }[] = [];
  const { engine } = flaky([httpError(500), httpError(502)]);
  await withRetry(engine, {
    baseDelayMs: 10, random: () => 1, sleep: async () => {},
    onRetry: ({ attempt, delayMs }) => seen.push({ attempt, delayMs }),
  })("s", ask);
  assert.deepEqual(seen, [{ attempt: 1, delayMs: 10 }, { attempt: 2, delayMs: 20 }]);
});

test("isTransient sorts the errors", () => {
  assert.equal(isTransient(httpError(429)), true);
  assert.equal(isTransient(httpError(500)), true);
  assert.equal(isTransient(httpError(401)), false);
  assert.equal(isTransient(Object.assign(new Error("fetch failed"), { cause: { code: "ECONNRESET" } })), true);
  assert.equal(isTransient(Object.assign(new Error("fetch failed"), { cause: { code: "ECONNREFUSED" } })), false);
  assert.equal(isTransient(new DOMException("timeout", "TimeoutError")), true);
  assert.equal(isTransient(new Error("Ollama 503 : est-il lancé, le modèle téléchargé ?")), true);
  assert.equal(isTransient(new Error("Ollama 404 : est-il lancé, le modèle téléchargé ?")), false);
  assert.equal(isTransient(new Error("simulation : plus de réponse prévue")), false);
});

test("withTimeout rejects an engine that is too slow, and lets a fast one through", async () => {
  const slow: Engine = () => new Promise((resolve) => setTimeout(() => resolve("tard"), 200));
  await assert.rejects(withTimeout(slow, 20)("s", ask), EngineTimeoutError);
  const fast: Engine = async () => "vite";
  assert.equal(await withTimeout(fast, 200)("s", ask), "vite");
});

test("robust: each attempt has its own time limit, and a timeout is retried", async () => {
  let calls = 0;
  const engine: Engine = async () => {
    if (++calls === 1) await new Promise((resolve) => setTimeout(resolve, 200));
    return "second";
  };
  assert.equal(await robust(engine, 20, { sleep: async () => {} })("s", ask), "second");
  assert.equal(calls, 2);
});

test("the request is sent unchanged at every attempt", async () => {
  const received: string[] = [];
  let calls = 0;
  const engine: Engine = async (system, messages) => {
    received.push(`${system}|${messages[0].content}`);
    if (++calls < 2) throw httpError(503);
    return "ok";
  };
  await withRetry(engine, { sleep: async () => {} })("consigne", ask);
  assert.deepEqual(received, ["consigne|Explique le TWR.", "consigne|Explique le TWR."]);
});
