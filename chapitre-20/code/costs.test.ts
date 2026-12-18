import test from "node:test";
import assert from "node:assert/strict";
import type { Engine } from "./engine.ts";
import { agent } from "./agent.ts";
import { tools } from "./tools.ts";
import { BudgetExceeded, budgetStatus, emptyUsage, estimateTokens, withBudget } from "./budget.ts";
import { cached, costOf, metered, routed, totalCost, withEscalation, type Ledger } from "./costs.ts";

const user = (content: string) => [{ role: "user" as const, content }];
const counting = (reply: string) => {
  const engine: Engine & { calls: number } = Object.assign(async () => (engine.calls++, reply), { calls: 0 });
  return engine;
};

test("estimates about one token per four characters, rounded up", () => {
  assert.equal(estimateTokens(""), 0);
  assert.equal(estimateTokens("abcd"), 1);
  assert.equal(estimateTokens("abcde"), 2);
});

test("budgetStatus adds input and output, and cuts at the ceiling", () => {
  assert.deepEqual(budgetStatus({ requests: 2, inputTokens: 1500, outputTokens: 500 }, 10_000), { used: 2000, budget: 10_000, remaining: 8000, exceeded: false });
  assert.equal(budgetStatus({ requests: 9, inputTokens: 9000, outputTokens: 1000 }, 10_000).exceeded, true);
});

test("the cost is the formula tokens x rate / one million", () => {
  assert.equal(costOf({ inputTokens: 1_000_000, outputTokens: 1_000_000 }, { in: 1, out: 5 }), 6);
  assert.equal(costOf({ inputTokens: 500_000, outputTokens: 0 }, { in: 2, out: 9 }), 1);
});

test("a call that could cross the request budget is refused BEFORE reaching the model", async () => {
  const model = counting("ok");
  const guarded = withBudget(model, emptyUsage(), { perRequest: 500, perDay: 100_000 }, 1000);
  await assert.rejects(guarded("s", user("bonjour")), (e) => e instanceof BudgetExceeded && e.scope === "request");
  assert.equal(model.calls, 0); // nothing was sent, nothing was paid
});

test("what is really used is recorded after each call", async () => {
  const day = emptyUsage();
  const guarded = withBudget(counting("1234567890123456"), day, { perRequest: 10_000, perDay: 10_000 }, 100);
  await guarded("12345678", user("12345678"));
  assert.deepEqual(guarded.request, { requests: 1, inputTokens: 4, outputTokens: 4 });
  assert.deepEqual(day, guarded.request);
});

test("the day budget is shared between requests", async () => {
  const day = emptyUsage();
  const limits = { perRequest: 10_000, perDay: 1_004 };
  const first = withBudget(counting("ok"), day, limits, 1000);
  await first("s", user("question"));
  const second = withBudget(counting("ok"), day, limits, 1000);
  await assert.rejects(second("s", user("question")), (e) => e instanceof BudgetExceeded && e.scope === "day");
});

test("two concurrent calls cannot both pass on the same remaining budget", async () => {
  const day = emptyUsage();
  const slow: Engine = async () => { await new Promise((r) => setTimeout(r, 20)); return "ok"; };
  const guarded = withBudget(slow, day, { perRequest: 100_000, perDay: 1_500 }, 1000); // room for ONE worst case, not two
  const results = await Promise.allSettled([guarded("s", user("a")), guarded("s", user("b"))]);
  assert.deepEqual(results.map((r) => r.status), ["fulfilled", "rejected"]);
  assert.ok((results[1] as PromiseRejectedResult).reason instanceof BudgetExceeded);
  assert.equal(day.requests, 1);
});

test("a failed call releases its reservation", async () => {
  const day = emptyUsage();
  const failing: Engine = async () => { throw new Error("réseau"); };
  const guarded = withBudget(failing, day, { perRequest: 10_000, perDay: 10_000 });
  await assert.rejects(guarded("s", user("a")), /réseau/);
  assert.deepEqual(day, emptyUsage());
});

test("the margin makes the projection more prudent than the 4-characters rule", async () => {
  const model = counting("ok");
  const text = "x".repeat(400); // 100 estimated tokens, 150 with a margin of 1.5
  const limits = { perRequest: 1_120, perDay: 100_000 };
  await withBudget(model, emptyUsage(), limits, 1000)("", user(text)); // 100 + 1000 <= 1120: accepted
  await assert.rejects(withBudget(model, emptyUsage(), limits, 1000, 1.5)("", user(text)), BudgetExceeded); // 150 + 1000 > 1120
});

test("a looping agent is stopped by the budget long before its turn limit", async () => {
  const looping: Engine = async () => '{"type":"tool","name":"get_price","args":{"isin":"FR0000120271"}}';
  const guarded = withBudget(looping, emptyUsage(), { perRequest: 4_000, perDay: 1_000_000 });
  await assert.rejects(agent("?", guarded, tools, { maxTurns: 100 }), BudgetExceeded);
  assert.ok(guarded.request.requests < 20, `${guarded.request.requests} calls`);
});

test("the message of the exception says which budget and how many tokens are left", () => {
  assert.match(new BudgetExceeded("day", 1500, 300).message, /du jour.*1500.*300/);
});

test("the cache serves an identical question without a second call", async () => {
  const model = counting("réponse");
  const memo = cached(model);
  await memo("s", user("Quels frais ?"));
  await memo("s", user("Quels frais ?"));
  assert.equal(model.calls, 1);
  assert.equal(memo.hits(), 1);
});

test("the cache does not mix two different questions, nor two different system prompts", async () => {
  const model = counting("r");
  const memo = cached(model);
  await memo("s", user("A"));
  await memo("s", user("B"));
  await memo("autre consigne", user("A"));
  assert.equal(model.calls, 3);
});

test("a cache hit consumes no budget", async () => {
  const day = emptyUsage();
  const memo = cached(withBudget(counting("ok"), day, { perRequest: 10_000, perDay: 10_000 }, 100));
  await memo("s", user("Q"));
  const after = day.inputTokens + day.outputTokens;
  await memo("s", user("Q"));
  assert.equal(day.inputTokens + day.outputTokens, after);
});

test("routing sends easy requests to the small model and hard ones to the large one", async () => {
  const small = counting("petit");
  const large = counting("grand");
  const engine = routed(small, large, (_s, m) => m[0].content.length > 20);
  assert.equal(await engine("s", user("court")), "petit");
  assert.equal(await engine("s", user("une question bien plus longue que vingt caractères")), "grand");
});

test("escalation calls the large model only when the small answer fails validation", async () => {
  const large = counting("fiable");
  assert.equal(await withEscalation(counting("???"), large, (r) => r.length > 5)("s", user("Q")), "fiable");
  assert.equal(large.calls, 1);
  const large2 = counting("fiable");
  assert.equal(await withEscalation(counting("réponse suffisante"), large2, (r) => r.length > 5)("s", user("Q")), "réponse suffisante");
  assert.equal(large2.calls, 0);
});

test("the ledger prices each call at the rate of the model that answered", async () => {
  const ledger: Ledger = [];
  await metered(counting("x".repeat(400)), "small", ledger)("y".repeat(400), user(""));
  await metered(counting("x".repeat(400)), "large", ledger)("y".repeat(400), user(""));
  assert.ok(totalCost(ledger) > 0);
  assert.ok(costOf(ledger[1], { in: 5, out: 25 }) > costOf(ledger[0], { in: 1, out: 5 }));
});
