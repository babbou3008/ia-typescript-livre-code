import test from "node:test";
import assert from "node:assert/strict";
import { turnOptions } from "./chat.ts";
import { FeeReport, outputFormat, readReport } from "./report-schema.ts";
import { collect } from "./report.ts";
import { fakeStream } from "./fake-stream.ts";

test("the first turn starts a session, the next ones resume it", () => {
  assert.equal("resume" in turnOptions(undefined), false);
  assert.equal(turnOptions("abc-123").resume, "abc-123");
});

test("every turn keeps the limits and the isolation", () => {
  for (const o of [turnOptions(undefined), turnOptions("abc")]) {
    assert.equal(o.maxTurns, 5);
    assert.equal(o.maxBudgetUsd, 1);
    assert.deepEqual(o.settingSources, []);
  }
});

test("extra options are added, but cannot remove the session", () => {
  const o = turnOptions("abc", { maxTurns: 2 });
  assert.equal(o.maxTurns, 2);
  assert.equal(o.resume, "abc");
});

test("the schema sent to the SDK is the schema we check with", () => {
  const schema = outputFormat.schema as { properties: Record<string, unknown>; required: string[] };
  assert.deepEqual(Object.keys(schema.properties), Object.keys(FeeReport.shape));
  assert.deepEqual(schema.required, ["code", "fee_percent", "comment"]);
});

test("readReport refuses a number where a text is expected, and a comma", () => {
  assert.throws(() => readReport({ code: "A", fee_percent: 1.2, comment: "x" }));
  assert.throws(() => readReport({ code: "A", fee_percent: "1,2", comment: "x" }));
  assert.throws(() => readReport(undefined));
  assert.deepEqual(readReport({ code: "A", fee_percent: "1.2", comment: "x" }), { code: "A", fee_percent: "1.2", comment: "x" });
});

test("a session id travels from one turn to the next", async () => {
  const first = await collect(fakeStream("session-1", { subtype: "success", result: "1,2 %" }));
  assert.equal(turnOptions(first.sessionId).resume, "session-1");
});
