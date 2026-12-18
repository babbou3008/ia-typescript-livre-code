import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { TOOLS, watchOptions } from "./options.ts";

const options = watchOptions({ writeDir: path.resolve("out"), readDirs: [path.resolve("publications")] });

test("the agent is not offered any shell: Bash and PowerShell are absent from `tools`", () => {
  assert.ok(Array.isArray(options.tools));
  for (const shell of ["Bash", "PowerShell"]) assert.equal(options.tools.includes(shell), false);
  assert.deepEqual(options.tools, TOOLS);
});

test("allowedTools never names a tool that `tools` hides, and dontAsk is on", () => {
  for (const name of options.allowedTools ?? []) assert.ok(TOOLS.includes(name), name);
  assert.equal(options.permissionMode, "dontAsk");
});

test("the guard is registered with onFailure block", () => {
  assert.equal(options.hooks?.PreToolUse?.[0]?.onFailure, "block");
});
