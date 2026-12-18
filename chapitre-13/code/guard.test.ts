import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import type { HookInput } from "@anthropic-ai/claude-agent-sdk";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileGuard, guardMatcher, isInside } from "./guard.ts";

const cwd = path.resolve("project");
const zones = { writeDir: path.join(cwd, "out"), readDirs: [path.join(cwd, "publications"), path.join(cwd, "out")] };
const guard = fileGuard(zones);
const call = (tool_name: string, tool_input: unknown, hook_event_name = "PreToolUse") =>
  guard(
    { hook_event_name, session_id: "t", transcript_path: "", cwd, tool_name, tool_input, tool_use_id: "x" } as HookInput,
    "x",
    { signal: new AbortController().signal },
  );
const denied = (out: Awaited<ReturnType<typeof call>>) =>
  "hookSpecificOutput" in out && out.hookSpecificOutput !== undefined && "permissionDecision" in out.hookSpecificOutput
    ? out.hookSpecificOutput.permissionDecision === "deny"
    : false;

test("isInside accepts the folder's content only", () => {
  assert.equal(isInside("out", "out/a.md"), true);
  assert.equal(isInside("out", "out/sub/a.md"), true);
  assert.equal(isInside("out", "out"), false); // the folder itself is not a file in it
  assert.equal(isInside("out", "out-copie/a.md"), false); // same prefix, other folder
  assert.equal(isInside("out", "out/../a.md"), false);
  assert.equal(isInside("out", "out/..x/a.md"), true); // a name that starts with two dots is not "..": no false alarm
});

test("writes: only inside out/ (relative paths from the cwd), Edit and NotebookEdit too, no path means denied", async () => {
  assert.deepEqual(await call("Write", { file_path: path.join(cwd, "out", "s.md"), content: "" }), {});
  assert.deepEqual(await call("Write", { file_path: "out/s.md", content: "" }), {});
  assert.equal(denied(await call("Write", { file_path: "s.md", content: "" })), true);
  const out = await call("Write", { file_path: path.join(cwd, "src", "app.ts"), content: "" });
  assert.equal(denied(out), true);
  assert.match(JSON.stringify(out), /seul le dossier out\//);
  assert.equal(denied(await call("Edit", { file_path: path.join(cwd, "a.ts"), old_string: "a", new_string: "b" })), true);
  assert.equal(denied(await call("NotebookEdit", { notebook_path: path.join(cwd, "a.ipynb") })), true);
  assert.deepEqual(await call("NotebookEdit", { notebook_path: path.join(cwd, "out", "a.ipynb") }), {});
  assert.equal(denied(await call("Write", {})), true);
  assert.equal(denied(await call("Write", null)), true);
  assert.equal(denied(await call("Write", { file_path: 42 })), true);
});

test("reads: publications/ and out/ only; Glob and Grep must name an allowed folder and a pattern that does not climb", async () => {
  assert.deepEqual(await call("Read", { file_path: path.join(cwd, "publications", "a.md") }), {});
  assert.deepEqual(await call("Read", { file_path: path.join(cwd, "out", "s.md") }), {});
  assert.equal(denied(await call("Read", { file_path: path.join(cwd, "..", ".ssh", "id_rsa") })), true);
  assert.equal(denied(await call("Read", { file_path: path.join(cwd, "src", "app.ts") })), true);
  assert.equal(denied(await call("Read", {})), true);
  assert.deepEqual(await call("Glob", { pattern: "*.md", path: path.join(cwd, "publications") }), {});
  assert.deepEqual(await call("Grep", { pattern: "x", path: path.join(cwd, "publications") }), {});
  assert.equal(denied(await call("Grep", { pattern: "x" })), true); // no folder: the default would be the cwd
  // the refusal tells the model what to do (a real run showed an agent giving up without this hint)
  assert.match(JSON.stringify(await call("Glob", { pattern: "*.md" })), /Indiquez le paramètre path/);
  assert.equal(denied(await call("Glob", { pattern: "*.md", path: cwd })), true);
  assert.equal(denied(await call("Glob", { pattern: "../*", path: path.join(cwd, "publications") })), true);
  assert.equal(denied(await call("Glob", { pattern: "/etc/*", path: path.join(cwd, "publications") })), true);
  assert.equal(denied(await call("Grep", { pattern: "x", path: path.join(cwd, "publications"), glob: "../**" })), true);
});

test("fail closed: an unverifiable path is refused, and the guard is registered so that its own failure blocks", async () => {
  const broken = await guard({ hook_event_name: "PreToolUse", session_id: "t", transcript_path: "", cwd: undefined, tool_name: "Write", tool_input: { file_path: "out/a.md" }, tool_use_id: "x" } as unknown as HookInput, "x", { signal: new AbortController().signal });
  assert.equal(denied(broken), true);
  assert.match(JSON.stringify(broken), /impossible à vérifier/);
  const matcher = guardMatcher(zones);
  assert.equal(matcher.onFailure, "block");
  assert.equal(matcher.hooks.length, 1);
});

// A symbolic link inside out/ that points outside it. A junction (folders only) needs no privilege on Windows.
function makeLinkedFolders() {
  const root = mkdtempSync(path.join(tmpdir(), "guard-"));
  const out = path.join(root, "out");
  const outside = path.join(root, "outside");
  mkdirSync(out);
  mkdirSync(outside);
  writeFileSync(path.join(outside, "secret.md"), "secret");
  try {
    symlinkSync(outside, path.join(out, "link"), "junction");
  } catch {
    return undefined; // links not allowed on this machine: the test is skipped, not passed
  }
  return { root, out, outside };
}

test("a symbolic link inside out/ that leads outside does not let a write or a read through", async (t) => {
  const folders = makeLinkedFolders();
  if (!folders) return t.skip("symbolic links are not allowed here");
  const linked = fileGuard({ writeDir: folders.out, readDirs: [folders.out] });
  const run = (tool_name: string, tool_input: unknown) =>
    linked({ hook_event_name: "PreToolUse", session_id: "t", transcript_path: "", cwd: folders.root, tool_name, tool_input, tool_use_id: "x" } as HookInput, "x", { signal: new AbortController().signal });
  assert.equal(denied(await run("Write", { file_path: path.join(folders.out, "link", "new.md"), content: "" })), true);
  assert.equal(denied(await run("Read", { file_path: path.join(folders.out, "link", "secret.md") })), true);
  assert.deepEqual(await run("Write", { file_path: path.join(folders.out, "ok.md"), content: "" }), {}); // a normal write still passes
  assert.equal(isInside(folders.out, path.join(folders.out, "link", "secret.md")), false);
});

test("other tools and other events are not its business", async () => {
  assert.deepEqual(await call("Bash", { command: "ls" }), {}); // not its business: Bash is closed by allowedTools, not by this guard
  assert.deepEqual(await call("Write", { file_path: path.join(cwd, "a.md") }, "PostToolUse"), {});
});
