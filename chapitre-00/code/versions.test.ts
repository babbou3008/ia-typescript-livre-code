import { test } from "node:test";
import assert from "node:assert/strict";
import { isRecentEnough } from "./versions.ts";

test("a newer major version is enough", () => {
  assert.equal(isRecentEnough("26.13.1", [22, 18]), true);
});

test("the same major version needs the minor version too", () => {
  assert.equal(isRecentEnough("22.18.0", [22, 18]), true);
  assert.equal(isRecentEnough("22.17.9", [22, 18]), false);
});

test("an older major version is refused", () => {
  assert.equal(isRecentEnough("20.19.0", [22, 18]), false);
});

test("minor versions are compared as numbers, not as text", () => {
  assert.equal(isRecentEnough("22.9.0", [22, 18]), false);
  assert.equal(isRecentEnough("22.100.0", [22, 18]), true);
});

test("the Node running this test is recent enough", () => {
  assert.equal(isRecentEnough(process.versions.node, [22, 18]), true);
});
