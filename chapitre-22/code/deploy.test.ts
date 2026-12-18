import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { simulated } from "./engine.ts";
import { signatureHeader, verifySignature } from "./signature.ts";
import { JobQueue, TransientError, type Job } from "./queue.ts";
import { createWebhookServer } from "./server.ts";
import { agentWork, flaky } from "./work.ts";
import { classifyErrors, looksTransient } from "./transient.ts";

const SECRET = "s3cret";
const T = 1_800_000_000;

// ---- signature ----------------------------------------------------------------------------

test("a signature made with the secret, the time and the exact body is accepted", () => {
  const body = '{"a":1}';
  assert.deepEqual(verifySignature(SECRET, signatureHeader(SECRET, T, body), body, T), { ok: true });
});

test("a wrong secret, a changed body and a re-serialized body are refused", () => {
  const body = '{"a":1}';
  const header = signatureHeader(SECRET, T, body);
  assert.deepEqual(verifySignature("autre", header, body, T), { ok: false, reason: "mismatch" });
  assert.deepEqual(verifySignature(SECRET, header, '{"a":2}', T), { ok: false, reason: "mismatch" });
  assert.deepEqual(verifySignature(SECRET, header, JSON.stringify(JSON.parse(body), null, 1), T), { ok: false, reason: "mismatch" }); // same JSON, other bytes
});

test("a signature outside the time window is refused, which stops the replay of an old request", () => {
  const body = "{}";
  assert.deepEqual(verifySignature(SECRET, signatureHeader(SECRET, T - 301, body), body, T), { ok: false, reason: "too-old" });
  assert.deepEqual(verifySignature(SECRET, signatureHeader(SECRET, T - 300, body), body, T), { ok: true }); // the boundary is inside
  assert.deepEqual(verifySignature(SECRET, signatureHeader(SECRET, T + 400, body), body, T), { ok: false, reason: "too-old" }); // far future too
});

test("a missing or malformed header is refused without raising", () => {
  assert.deepEqual(verifySignature(SECRET, undefined, "{}", T), { ok: false, reason: "missing" });
  assert.deepEqual(verifySignature(SECRET, "", "{}", T), { ok: false, reason: "missing" });
  for (const bad of ["n'importe quoi", `t=${T}`, `t=abc,v1=${"0".repeat(64)}`, `t=${T},v1=abcd`, `t=${T},v1=${"z".repeat(64)}`]) {
    assert.deepEqual(verifySignature(SECRET, bad, "{}", T), { ok: false, reason: "malformed" }, bad);
  }
});

// ---- queue --------------------------------------------------------------------------------

// A clock and a sleep that do not wait: sleeping just moves the clock forward.
function fakeTime() {
  const time = { now: 0, slept: [] as number[] };
  return { time, now: () => time.now, sleep: async (ms: number) => { time.slept.push(ms); time.now += ms; } };
}

test("a job is done once, and the same key does not start it again", async () => {
  let runs = 0;
  const queue = new JobQueue(async (p) => (runs++, `fait ${p}`), fakeTime());
  const first = queue.submit("k1", "A");
  const again = queue.submit("k1", "A");
  assert.equal(first.created, true);
  assert.equal(again.created, false);
  assert.equal(again.job.id, first.job.id);
  await queue.idle();
  assert.equal(runs, 1);
  assert.equal(queue.get(first.job.id)?.status, "done");
  assert.equal(queue.get(first.job.id)?.result, "fait A");
});

test("a transient error is retried with a doubling delay, then the job succeeds", async () => {
  let calls = 0;
  const ft = fakeTime();
  const queue = new JobQueue(async () => { if (++calls < 3) throw new TransientError("panne"); return "ok"; }, { ...ft, baseDelayMs: 100, maxAttempts: 4 });
  const { job } = queue.submit("k", "x");
  await queue.idle();
  assert.equal(job.status, "done");
  assert.equal(job.attempts, 3);
  assert.deepEqual(ft.time.slept, [100, 200]);
});

test("after the last attempt the job is failed and keeps the last error", async () => {
  const queue = new JobQueue(async () => { throw new TransientError("toujours en panne"); }, { ...fakeTime(), maxAttempts: 3, baseDelayMs: 1 });
  const { job } = queue.submit("k", "x");
  await queue.idle();
  assert.deepEqual([job.status, job.attempts, job.error], ["failed", 3, "toujours en panne"]);
});

test("an error that is not transient is not retried", async () => {
  let calls = 0;
  const queue = new JobQueue(async () => { calls++; throw new Error("bug"); }, { ...fakeTime(), maxAttempts: 5 });
  const { job } = queue.submit("k", "x");
  await queue.idle();
  assert.deepEqual([job.status, calls], ["failed", 1]);
});

test("an attempt that lasts too long is aborted, then retried", async () => {
  let calls = 0;
  let aborted = false;
  const queue = new JobQueue(
    (_p, signal) => {
      if (++calls === 1) return new Promise<string>((_, reject) => signal.addEventListener("abort", () => { aborted = true; reject(new Error("abandonné")); }));
      return Promise.resolve("ok");
    },
    { sleep: async () => {}, timeoutMs: 20, baseDelayMs: 0 }, // real clock for the timer, no waiting for the retry delay
  );
  const { job } = queue.submit("k", "x");
  await queue.idle();
  assert.equal(aborted, true);
  assert.deepEqual([job.status, job.attempts], ["done", 2]);
});

test("a job that waits for its retry does not block the others", async () => {
  const order: string[] = [];
  let first = true;
  const queue = new JobQueue(async (p) => {
    if (p === "A" && first) { first = false; throw new TransientError("panne"); }
    order.push(p);
    return p;
  }, { ...fakeTime(), baseDelayMs: 500 });
  queue.submit("a", "A");
  queue.submit("b", "B");
  await queue.idle();
  assert.deepEqual(order, ["B", "A"]);
});

test("the jobs survive a restart, and a job that was running starts again", async () => {
  const dir = mkdtempSync(join(tmpdir(), "queue-"));
  try {
    const file = join(dir, "jobs.json");
    const job = (id: string, status: Job["status"]): Job => ({ id, key: `key-${id}`, payload: id, status, attempts: 1, notBefore: 0 });
    writeFileSync(file, JSON.stringify([job("a", "done"), job("b", "running"), job("c", "queued")]));
    const ran: string[] = [];
    const queue = new JobQueue(async (p) => (ran.push(p), "ok"), { ...fakeTime(), file });
    await queue.idle();
    assert.deepEqual(ran.sort(), ["b", "c"]); // "a" was done: not played again
    assert.equal(queue.submit("key-a", "a").created, false); // its idempotency key is remembered
    const saved = JSON.parse(readFileSync(file, "utf8")) as Job[];
    assert.deepEqual(saved.map((j) => j.status), ["done", "done", "done"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- the job: the agent ----------------------------------------------------------------------

const answerScript = () => ['{"type":"answer","text":"bonjour"}'];

test("the work runs the agent and returns its answer", async () => {
  const work = agentWork(() => simulated(answerScript()));
  assert.equal(await work(JSON.stringify({ event: "q", question: "Salut ?" }), new AbortController().signal), "bonjour");
});

test("an invalid event is a plain error (no retry), an overloaded service a transient one", async () => {
  const work = agentWork(() => flaky(simulated(answerScript()), { left: 1 }));
  const signal = new AbortController().signal;
  await assert.rejects(work(JSON.stringify({ event: "q" }), signal), (e) => !(e instanceof TransientError) && /champs : question/.test((e as Error).message));
  await assert.rejects(work(JSON.stringify({ event: "q", question: "?" }), signal), TransientError);
});

test("an aborted attempt stops before the next model call", async () => {
  const controller = new AbortController();
  controller.abort();
  const work = agentWork(() => simulated(answerScript()));
  await assert.rejects(work(JSON.stringify({ event: "q", question: "?" }), controller.signal), /abort/i);
});

// ---- the server -----------------------------------------------------------------------------

async function withServer(run: (base: string, queue: JobQueue, logs: string[]) => Promise<void>) {
  const logs: string[] = [];
  const queue = new JobQueue(async (p) => `reçu ${p.length}`, fakeTime());
  const server = createWebhookServer(queue, { secret: SECRET, nowSeconds: () => T, log: (l) => logs.push(l) });
  await new Promise<void>((r) => server.listen(0, r));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, queue, logs);
  } finally {
    server.close();
  }
}
const post = (base: string, body: string, headers: Record<string, string>) => fetch(`${base}/webhooks`, { method: "POST", body, headers });
const sig = (body: string) => ({ "x-signature": signatureHeader(SECRET, T, body) });

test("the server refuses an unsigned or wrongly signed request, and tells the caller nothing more", async () => {
  await withServer(async (base, queue, logs) => {
    const body = '{"id":"k","event":"x","question":"?"}';
    const r1 = await post(base, body, {});
    const r2 = await post(base, body, { "x-signature": signatureHeader("autre", T, body) });
    assert.deepEqual([r1.status, r2.status], [401, 401]);
    assert.deepEqual(await r2.json(), { error: "signature invalide" });
    assert.deepEqual(logs, ["signature refusée : missing", "signature refusée : mismatch"]);
    assert.equal(queue.findByKey("k"), undefined); // nothing was stored
  });
});

test("a valid event gets 202 at once, a replay 200 and the same job, another content with the same id 422", async () => {
  await withServer(async (base, queue) => {
    const body = '{"id":"evt-9","event":"x","question":"?"}';
    const first = await post(base, body, sig(body));
    assert.equal(first.status, 202);
    const { id } = (await first.json()) as { id: string };
    assert.equal(first.headers.get("location"), `/jobs/${id}`);
    const replay = await post(base, body, sig(body));
    assert.equal(replay.status, 200);
    assert.deepEqual(await replay.json(), { id, duplicate: true });
    const other = '{"id":"evt-9","event":"x","question":"autre"}';
    assert.equal((await post(base, other, sig(other))).status, 422);
    await queue.idle();
    assert.deepEqual(await (await fetch(`${base}/jobs/${id}`)).json(), { id, status: "done", attempts: 1, result: "reçu 41" });
  });
});

test("a valid request replayed with other headers does not start the work again", async () => {
  let runs = 0;
  const queue = new JobQueue(async () => (runs++, "ok"), fakeTime());
  const server = createWebhookServer(queue, { secret: SECRET, nowSeconds: () => T });
  await new Promise<void>((r) => server.listen(0, r));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const body = '{"id":"evt-1","event":"x","question":"?"}';
    const codes: number[] = [];
    for (const extra of [{}, { "idempotency-key": "evt-1-bis" }, { "idempotency-key": "evt-1-ter", "x-request-id": "7" }]) {
      codes.push((await post(base, body, { ...sig(body), ...extra })).status);
    }
    await queue.idle();
    assert.deepEqual(codes, [202, 200, 200]);
    assert.equal(runs, 1); // before the id was part of the signed body, this ran 3 times
    // Changing the id to get a new job breaks the signature.
    const forged = body.replace("evt-1", "evt-2");
    assert.equal((await post(base, forged, sig(body))).status, 401);
    assert.equal(queue.findByKey("evt-2"), undefined);
  } finally {
    server.close();
  }
});

test("the HMAC is computed on the received bytes, even when they are not valid UTF-8", async () => {
  const bytes = Buffer.concat([Buffer.from('{"id":"b1","event":"x","question":"a'), Buffer.from([0xff]), Buffer.from('b"}')]);
  const header = signatureHeader(SECRET, T, bytes);
  assert.deepEqual(verifySignature(SECRET, header, bytes, T), { ok: true });
  // A text round trip replaces the invalid byte: the signature of the sender no longer matches.
  assert.deepEqual(verifySignature(SECRET, header, bytes.toString("utf8"), T), { ok: false, reason: "mismatch" });
  await withServer(async (base) => {
    const r = await fetch(`${base}/webhooks`, { method: "POST", body: bytes, headers: { "x-signature": header } });
    assert.equal(r.status, 202);
  });
});

test("the server refuses invalid JSON, a missing id, an oversized body and an unknown job", async () => {
  await withServer(async (base) => {
    const bad = "pas du json";
    assert.equal((await post(base, bad, sig(bad))).status, 400);
    assert.equal((await post(base, "{}", sig("{}"))).status, 400);
    const big = JSON.stringify({ id: "big", x: "a".repeat(1_100_000) });
    assert.equal((await post(base, big, sig(big))).status, 413);
    assert.equal((await fetch(`${base}/jobs/inconnu`)).status, 404);
  });
});

// ---- real errors, not only our own ---------------------------------------------------------

const realError = (status: number | undefined, name: string, cause?: unknown) => Object.assign(new Error(`${status ?? "pas de statut"}`), { name, status, cause });
const refused = new TypeError("fetch failed", { cause: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }) });

test("errors thrown by real engines are classified: 429, 5xx and network failures are retryable, 400 and 401 are not", () => {
  assert.equal(looksTransient(realError(429, "RateLimitError")), true);
  assert.equal(looksTransient(realError(529, "OverloadedError")), true);
  assert.equal(looksTransient(realError(undefined, "APIConnectionError", refused)), true);
  assert.equal(looksTransient(refused), true);
  assert.equal(looksTransient(new Error("Ollama 503 : est-il lancé ?")), true);
  assert.equal(looksTransient(realError(401, "AuthenticationError")), false);
  assert.equal(looksTransient(realError(400, "BadRequestError")), false);
  assert.equal(looksTransient(new Error("bug")), false);
});

test("a 429 from the engine makes the queue retry the job, a 401 makes it fail at once", async () => {
  const run = async (error: Error) => {
    let calls = 0;
    const engine = classifyErrors(async () => { if (++calls === 1) throw error; return '{"type":"answer","text":"ok"}'; });
    const queue = new JobQueue(async (p, signal) => agentWork(() => engine)(p, signal), { ...fakeTime(), baseDelayMs: 1 });
    const { job } = queue.submit("k", JSON.stringify({ id: "k", event: "q", question: "?" }));
    await queue.idle();
    return [job.status, job.attempts];
  };
  assert.deepEqual(await run(realError(429, "RateLimitError")), ["done", 2]);
  assert.deepEqual(await run(realError(401, "AuthenticationError")), ["failed", 1]);
});
