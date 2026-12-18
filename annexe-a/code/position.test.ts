import test from "node:test";
import assert from "node:assert/strict";
import { label, total } from "./position.ts";

test("totals the positions at the given prices", () => {
  assert.equal(total([{ isin: "A", quantity: 2 }], { A: 10 }), 20);
});

test("a position with no price counts for nothing", () => {
  assert.equal(total([{ isin: "A", quantity: 2 }], {}), 0);
});

test("the label uses the injected clock", () => {
  assert.equal(label(() => new Date("2026-11-20T12:00:00Z")), "Valeur au 2026-11-20");
});
