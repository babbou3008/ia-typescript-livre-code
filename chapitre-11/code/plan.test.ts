import test from "node:test";
import assert from "node:assert/strict";
import { simulated, type Engine, type Message } from "./engine.ts";
import { checkPlan, execute, Plan, PlanDeclined, planAndExecute, PlanRejected } from "./plan.ts";
import { makeTools } from "./tools.ts";

const step = (tool: string, args: Record<string, unknown>, saveAs: string) => ({ tool, args, saveAs });
const plan = (...steps: ReturnType<typeof step>[]) => JSON.stringify({ steps });
const GET = step("get_price", { isin: "FR0000120271" }, "p");
const MUL = step("multiply", { a: "$p", b: "120" }, "v");
const ORDER = step("send_order", { isin: "FR0000120271", quantity: 10 }, "o");
const limits = { maxCost: 10, allowSensitive: false };
const check = (...steps: ReturnType<typeof step>[]) => checkPlan(Plan.parse({ steps }), makeTools(), limits);

function recorder(script: string[]) {
  const inner = simulated(script);
  const seen: Message[][] = [];
  const engine: Engine = async (system, messages) => (seen.push([...messages]), inner(system, messages));
  return { engine, seen };
}

test("checkPlan finds each kind of problem", () => {
  assert.deepEqual(check(GET, MUL), []);
  assert.match(check(step("delete_portfolio", { name: "x" }, "x"))[0], /outil inconnu/);
  assert.match(check(MUL, GET)[0], /« \$p » n'est pas encore défini/); // defined later is still a problem
  assert.match(check(GET, step("get_price", { isin: "FR0000131104" }, "p")).join(), /déjà utilisé/);
  const args = check(step("multiply", { a: "2", c: "3" }, "v")).join();
  assert.match(args, /argument manquant « b »/);
  assert.match(args, /argument inconnu « c »/);
  assert.match(check(step("multiply", { a: "dix", b: "2" }, "v"))[0], /a : /);
});

test("limits: order of 1000 shares, total cost, size of the plan, no approver", () => {
  const big = Plan.parse({ steps: [step("send_order", { isin: "FR0000120271", quantity: 1000 }, "o")] });
  assert.match(checkPlan(big, makeTools(), { maxCost: 100, allowSensitive: true })[0], /quantity/);
  const many = [1, 2, 3, 4, 5, 6].map((i) => step("get_price", { isin: "FR0000120271" }, `p${i}`));
  assert.match(check(...many).join(), /coût total 12 supérieur au maximum 10/);
  assert.equal(Plan.safeParse({ steps: [] }).success, false);
  const nine = Array.from({ length: 9 }, (_, i) => step("add", { a: "1", b: "1" }, `s${i}`));
  assert.equal(Plan.safeParse({ steps: nine }).success, false);
  assert.match(check(ORDER)[0], /accord d'un humain/);
});

test("a rejected plan runs nothing, and the planner is told why", async () => {
  const journal: string[] = [];
  const planner = recorder([plan(GET, step("delete_portfolio", {}, "x")), plan(GET, MUL)]);
  const result = await planAndExecute("?", planner.engine, makeTools(journal));
  assert.deepEqual(journal, ["get_price FR0000120271", "multiply 61.42 120"]); // the get_price of plan 1 never ran
  assert.equal(result.replans, 1);
  assert.match(planner.seen[1][0].content, /outil inconnu/);
  assert.equal(result.results.v, "7370.4"); // exact computation
});

test("bad plans: bounded retries end in PlanRejected, a non-JSON answer counts as a bad plan", async () => {
  const journal: string[] = [];
  const bad = plan(step("delete_portfolio", {}, "x"));
  await assert.rejects(planAndExecute("?", simulated([bad, bad]), makeTools(journal)), PlanRejected);
  assert.deepEqual(journal, []);
  const result = await planAndExecute("?", simulated(["voici mon plan", plan(GET)]), makeTools());
  assert.equal(result.replans, 1);
});

test("a plan with an order runs only after a human yes; a no stops everything", async () => {
  const journal: string[] = [];
  let shown = "";
  await planAndExecute("?", simulated([plan(ORDER)]), makeTools(journal), { approve: async (text) => ((shown = text), true) });
  assert.match(shown, /\[SENSIBLE\]/);
  assert.deepEqual(journal, ["send_order FR0000120271 10"]);
  const none: string[] = [];
  await assert.rejects(planAndExecute("?", simulated([plan(GET, ORDER)]), makeTools(none), { approve: async () => false, maxCost: 20 }), PlanDeclined);
  assert.deepEqual(none, []); // even the harmless get_price did not run
});

test("run-time failures: one new plan built from the error, bounded, arguments checked again", async () => {
  const bad = plan(step("get_price", { isin: "FR0000000000" }, "p"));
  const planner = recorder([bad, plan(GET)]);
  const result = await planAndExecute("?", planner.engine, makeTools());
  assert.deepEqual(result.results, { p: "61.42" });
  assert.match(planner.seen[1][0].content, /ISIN inconnu : FR0000000000/);
  const again = recorder([bad, bad, bad]);
  await assert.rejects(planAndExecute("?", again.engine, makeTools(), { maxReplans: 1 }), PlanRejected);
  assert.equal(again.seen.length, 2);
  // multiply receives the text "inconnu" instead of a number: the second check catches it
  const tools = makeTools();
  tools.get_price.run = () => "inconnu";
  await assert.rejects(planAndExecute("?", simulated([plan(GET, MUL), plan(GET, MUL)]), tools), PlanRejected);
});

// ---- An order that already left is never sent again ----
const BAD_PRICE = step("get_price", { isin: "FR0000000000" }, "q"); // well formed, unknown at run time

test("a step fails after an order: the order is not sent a second time", async () => {
  const journal: string[] = [];
  const asked: string[] = [];
  // plan 1 sends the order then fails; plan 2 repeats the order (the defect) and is refused; plan 3 leaves it out.
  const planner = recorder([plan(ORDER, BAD_PRICE), plan(ORDER, GET), plan(GET)]);
  const result = await planAndExecute("?", planner.engine, makeTools(journal), {
    approve: async (text) => (asked.push(text), true),
    maxCost: 20,
    maxReplans: 2,
  });
  assert.equal(journal.filter((l) => l.startsWith("send_order")).length, 1);
  assert.match(planner.seen[1][0].content, /DÉJÀ été exécutées/);
  assert.match(planner.seen[2][0].content, /déjà exécuté, un outil sensible n'est jamais rejoué/);
  assert.equal(asked.length, 1); // plan 2 was rejected before any new approval; plan 3 has no sensitive step
  assert.deepEqual(result.results, { p: "61.42" });
});

test("a second, legitimate order shows what already left; a human no says so", async () => {
  const journal: string[] = [];
  const asked: string[] = [];
  const order2 = step("send_order", { isin: "FR0000131104", quantity: 5 }, "o2");
  await planAndExecute("?", simulated([plan(ORDER, BAD_PRICE), plan(order2, GET)]), makeTools(journal), {
    approve: async (text) => (asked.push(text), true),
    maxCost: 20,
  });
  assert.equal(asked.length, 2);
  assert.doesNotMatch(asked[0], /DÉJÀ PARTI/);
  assert.match(asked[1], /DÉJÀ PARTI[\s\S]*send_order\(\{"isin":"FR0000120271","quantity":10\}\)/);
  assert.deepEqual(journal.filter((l) => l.startsWith("send_order")), ["send_order FR0000120271 10", "send_order FR0000131104 5"]);
  const error = await planAndExecute("?", simulated([plan(ORDER, BAD_PRICE), plan(order2)]), makeTools(), {
    approve: async (text) => !text.includes("DÉJÀ PARTI"),
    maxCost: 20,
  }).catch((e) => e);
  assert.ok(error instanceof PlanDeclined);
  assert.match(error.message, /déjà parties[\s\S]*FR0000120271/);
});

test("execute itself refuses to run an identical sensitive step twice", async () => {
  const journal: string[] = [];
  const ran = [{ tool: "send_order", args: { isin: "FR0000120271", quantity: 10 }, result: "x" }];
  await assert.rejects(execute(Plan.parse({ steps: [ORDER] }), makeTools(journal), () => {}, ran), /jamais rejoué/);
  assert.deepEqual(journal, []);
});
