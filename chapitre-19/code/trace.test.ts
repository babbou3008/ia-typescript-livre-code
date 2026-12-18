import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { simulated, type Engine } from "./engine.ts";
import { counterIds, estimateTokens, fakeClock, fileSink, readSpans, redact, render, summarize, Tracer, tracedEngine, type Span } from "./trace.ts";
import { tracedAgent } from "./traced-agent.ts";
import { isinIsValid, makeTools, policy } from "./tools.ts";

function setup() {
  const spans: Span[] = [];
  const clock = fakeClock();
  const tracer = new Tracer((s) => spans.push(s), clock.now, counterIds("t"));
  return { spans, clock, tracer };
}
const call = (name: string, args: unknown) => JSON.stringify({ type: "tool", name, args });
const answer = (text: string) => JSON.stringify({ type: "answer", text });

test("a model call becomes a span with sizes, and the prompt content is not stored", async () => {
  const { spans, tracer } = setup();
  const engine = tracedEngine(simulated(["réponse courte"]), tracer, { traceId: "r1" });
  await engine("Consigne secrète du client Dupont", [{ role: "user", content: "Mon IBAN est FR7630006000011234567890189" }]);
  assert.equal(spans.length, 1);
  assert.equal(spans[0].kind, "llm");
  assert.ok(spans[0].inTokens! > 0 && spans[0].outTokens! > 0);
  assert.doesNotMatch(JSON.stringify(spans), /Dupont|IBAN|7630006/);
});

test("a failing call is recorded as an error, then the error is thrown again", async () => {
  const { spans, tracer } = setup();
  const boom: Engine = async () => { throw new Error("401 pour jean.dupont@example.com avec sk-ant-api03-abcDEF123"); };
  await assert.rejects(tracedEngine(boom, tracer, { traceId: "r1" })("s", [{ role: "user", content: "x" }]), /401/);
  assert.equal(spans[0].status, "error");
  assert.match(spans[0].error!, /\[email\]/);
  assert.match(spans[0].error!, /\[cle\]/);
  assert.doesNotMatch(spans[0].error!, /dupont|abcDEF/);
});

test("redact reads no-break spaces, dashes and full-width digits; hides GitHub tokens and JWT", () => {
  const iban = "FR76 3000 6000 0112 3456 7890 189";
  assert.equal(redact(iban.replaceAll(" ", "\u00a0")), "[iban]");
  assert.equal(redact(iban.replaceAll(" ", "\u202f")), "[iban]");
  assert.equal(redact(iban.replaceAll(" ", "-")), "[iban]");
  assert.equal(redact("FR76  3000 6000 0112 3456 7890 189"), "[iban]");
  assert.equal(redact("carte \uff14\uff19\uff17\uff10\uff11\uff10\uff11\uff12\uff13\uff14\uff15\uff16\uff17\uff18\uff19\uff10"), "carte [numero]");
  assert.equal(redact("carte 4970\u00a01012\u00a03456\u00a07890"), "carte [numero]");
  assert.equal(redact("token ghp_" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"), "token [cle]");
  assert.equal(redact("github_pat_" + "11ABCDEFG0abcdefghijkl_mnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"), "[cle]");
  assert.equal(redact("jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.c2lnbmF0dXJl fin"), "jwt [cle] fin");
  assert.equal(redact("ordre 10 FR0000120271 le 20/11/2026, 9 747,00 €"), "ordre 10 FR0000120271 le 20/11/2026, 9 747,00 €");
});

test("redact hides emails, keys, IBAN and card-like numbers", () => {
  assert.equal(redact("a@b.fr"), "[email]");
  assert.equal(redact("FR76 3000 6000 0112 3456 7890 189"), "[iban]");
  assert.equal(redact("carte 4970123456789012"), "carte [numero]");
  assert.equal(redact("FR0000120271"), "FR0000120271"); // an ISIN is public data, kept
  assert.equal(redact("fr76 3000 6000 0112 3456 7890 189"), "[iban]");
  assert.equal(redact("carte 4970 1012 3456 7890"), "carte [numero]");
  assert.equal(redact("carte 4970-1012-3456-7890"), "carte [numero]");
  assert.equal(redact("Authorization: Bearer eyJhbGciOi.abc-def_123"), "Authorization: [cle]");
  assert.equal(redact("sk-proj-AbC123_xyz-789 et sk-ant-api03-AbC123"), "[cle] et [cle]");
  assert.equal(redact("AKIAIOSFODNN7EXAMPLE"), "[cle]");
});

test("every step of a run shares the correlation id and points to its parent", async () => {
  const { spans, tracer } = setup();
  const engine = simulated([call("get_price", { isin: "FR0000120271" }), answer("61,42 €")]);
  const r = await tracedAgent(tracer, "?", engine, makeTools({ strict: true }), policy, { correlationId: "req-7" });
  assert.equal(r.traceId, "req-7");
  assert.ok(spans.every((s) => s.traceId === "req-7"));
  const root = spans.find((s) => s.kind === "run")!;
  assert.equal(root.parentId, undefined);
  assert.ok(spans.filter((s) => s !== root).every((s) => s.parentId === root.spanId));
});

test("a trace id is created when the caller gives none", async () => {
  const { tracer } = setup();
  const r = await tracedAgent(tracer, "?", simulated([answer("ok")]), makeTools({ strict: true }), policy);
  assert.match(r.traceId, /^t\d+$/);
});

test("a tool span keeps only the arguments allowed by the policy", async () => {
  const { spans, tracer } = setup();
  const tools = makeTools({ strict: true });
  const engine = simulated([call("multiply", { a: "120", b: "61.42" }), answer("ok")]);
  await tracedAgent(tracer, "?", engine, tools, { args: { multiply: ["a"] }, results: [] });
  const span = spans.find((s) => s.name === "multiply")!;
  assert.deepEqual(span.attrs, { a: "120" }); // b and the result are not kept
});

test("durations come from the clock, and the summary adds up the run", async () => {
  const { spans, clock, tracer } = setup();
  const slow: Engine = async () => (clock.advance(250), answer("ok"));
  const { traceId } = await tracedAgent(tracer, "?", slow, makeTools({ strict: true }), policy);
  const s = summarize(spans, traceId);
  assert.equal(s.ms, 250);
  assert.equal(s.outTokens, estimateTokens(answer("ok")));
  assert.deepEqual([s.modelCalls, s.toolCalls, s.errors], [1, 0, 0]);
});

test("the trace survives a write to a file and a reading", async () => {
  const dir = mkdtempSync(join(tmpdir(), "trace-"));
  try {
    const file = join(dir, "t.jsonl");
    const tracer = new Tracer(fileSink(file), fakeClock().now, counterIds("f"));
    const { traceId } = await tracedAgent(tracer, "?", simulated([answer("ok")]), makeTools({ strict: true }), policy);
    const text = render(readSpans(file), traceId);
    assert.match(text, /^agent 0 ms/);
    assert.match(text, /\n  llm /);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the ISIN check digit rejects swapped digits and accepts real codes", () => {
  assert.equal(isinIsValid("FR0000120271"), true);
  assert.equal(isinIsValid("FR0000131104"), true);
  assert.equal(isinIsValid("FR0000120721"), false);
  assert.equal(isinIsValid("trop court"), false);
});

test("incident: with a lax tool, the trace shows the wrong ISIN and an unknown price", async () => {
  const { spans, tracer } = setup();
  const engine = simulated([call("get_price", { isin: "FR0000120721" }), answer("Je ne trouve pas de cours.")]);
  const { traceId } = await tracedAgent(tracer, "?", engine, makeTools({ strict: false }), policy);
  const price = spans.find((s) => s.name === "get_price")!;
  assert.equal(price.status, "ok"); // nothing failed: that is why the bug is silent
  assert.deepEqual(price.attrs, { isin: "FR0000120721", result: '"inconnu"' });
  assert.match(render(spans, traceId), /isin=FR0000120721 result="inconnu"/);
});

test("incident fixed: the strict tool turns the typo into an error span, and the agent recovers", async () => {
  const { spans, tracer } = setup();
  const engine = simulated([
    call("get_price", { isin: "FR0000120721" }),
    call("get_price", { isin: "FR0000120271" }),
    answer("61,42 €"),
  ]);
  const { answer: text } = await tracedAgent(tracer, "?", engine, makeTools({ strict: true }), policy);
  assert.equal(text, "61,42 €");
  const prices = spans.filter((s) => s.name === "get_price");
  assert.deepEqual(prices.map((s) => s.status), ["error", "ok"]);
});
