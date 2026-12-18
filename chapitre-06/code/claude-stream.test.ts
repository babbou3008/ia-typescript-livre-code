import { test } from "node:test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { claudeStreamFrom } from "./claude-stream.ts";
import { collect } from "./stream.ts";

const ask = [{ role: "user" as const, content: "Explique le TWR." }];

// Runs the stream through a fake `claude`: node running fake-claude.ts with a scenario.
const run = (command: string[]) => collect(claudeStreamFrom(command)("s", ask));
const fake = (scenario: string) => [process.execPath, fileURLToPath(new URL("./fake-claude.ts", import.meta.url)), scenario];

test("claudeStream gives the text pieces of a good run", async () => {
  assert.deepEqual(await run(fake("ok")), { text: "Le TWR neutralise.", status: "complete" });
});

test("a missing claude is 'interrupted', not an empty 'complete'", async () => {
  const result = await run(["claude-n-existe-pas"]);
  assert.equal(result.status, "interrupted");
  assert.match(result.error ?? "", /claude introuvable/);
});

test("an is_error result (not logged in) is reported", async () => {
  const result = await run(fake("not-logged-in"));
  assert.equal(result.status, "interrupted");
  assert.match(result.error ?? "", /Not logged in/);
});

test("a failing exit code without a result is reported", async () => {
  const result = await run(fake("crash"));
  assert.equal(result.status, "interrupted");
  assert.match(result.error ?? "", /code 3/);
});
