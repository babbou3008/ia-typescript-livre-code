import test from "node:test";
import assert from "node:assert/strict";
import { makePolicy } from "./policy.ts";

// canUseTool may return null ("I answered elsewhere"): our policy never does, and a test says so.
const decided = async <T>(p: Promise<T | null>): Promise<T> => {
  const r = await p;
  assert.notEqual(r, null);
  return r as T;
};
const ctx = { signal: new AbortController().signal, toolUseID: "t", requestId: "r" };

function setup(answer: boolean) {
  const asked: string[] = [];
  const log: string[] = [];
  const policy = makePolicy(async (name) => (asked.push(name), answer), (l) => log.push(l));
  return { policy, asked, log };
}

test("read-only tools are allowed without asking anybody", async () => {
  const { policy, asked } = setup(false);
  assert.deepEqual(await decided(policy("mcp__funds__get_fee", { code: "ACT-01" }, ctx)), { behavior: "allow", updatedInput: { code: "ACT-01" } });
  assert.deepEqual(asked, []);
});

test("a modifying tool asks the human, and obeys the answer", async () => {
  const yes = setup(true);
  assert.equal((await decided(yes.policy("mcp__funds__save_comment", { code: "A", comment: "x" }, ctx))).behavior, "allow");
  const no = setup(false);
  const refused = await decided(no.policy("mcp__funds__save_comment", { code: "A", comment: "x" }, ctx));
  assert.equal(refused.behavior, "deny");
  assert.deepEqual(no.asked, ["mcp__funds__save_comment"]);
});

test("everything that is not listed is denied (deny by default)", async () => {
  const { policy, asked } = setup(true);
  for (const name of ["Bash", "Write", "mcp__funds__inconnu", "mcp__autre__get_fee", ""]) {
    const r = await decided(policy(name, {}, ctx));
    assert.equal(r.behavior, "deny", name);
  }
  assert.deepEqual(asked, []); // nobody is even asked
});

test("a denial carries a message that tells the model what to do", async () => {
  const { policy } = setup(false);
  const r = await decided(policy("mcp__funds__save_comment", {}, ctx));
  assert.ok(r.behavior === "deny" && /Ne la refais pas/.test(r.message));
});

test("every decision is journaled", async () => {
  const { policy, log } = setup(false);
  await policy("mcp__funds__get_fee", {}, ctx);
  await policy("Bash", {}, ctx);
  assert.equal(log.length, 2);
  assert.match(log[1], /deny.*Bash/);
});
