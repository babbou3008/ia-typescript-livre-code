import test from "node:test";
import assert from "node:assert/strict";
import { collect } from "./report.ts";
import { fakeStream } from "./fake-stream.ts";

test("a success gives answer, session and cost; an exceeded budget is a failure; denied tools are reported", async () => {
  const ok = await collect(fakeStream("s-1", { subtype: "success", result: "fait" }));
  assert.deepEqual(ok, { ok: true, text: "fait", denials: [], sessionId: "s-1", costUsd: 0.0412 });
  const over = await collect(fakeStream("s-2", { subtype: "error_max_budget_usd" }));
  assert.equal(over.ok, false);
  assert.match(over.text, /budget en dollars dépassé/);
  const denied = await collect(fakeStream("s-3", { subtype: "success", result: "ok" }, ["Write", "Bash"]));
  assert.deepEqual(denied.denials, ["Write", "Bash"]);
});

test("an empty stream is not a success", async () => {
  const r = await collect((async function* () {})());
  assert.equal(r.ok, false);
});
