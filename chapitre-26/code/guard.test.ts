import test from "node:test";
import assert from "node:assert/strict";
import { unsupportedNumbers } from "./guard.ts";

// A tool result as the agent keeps it (JSON, units given by the names of the keys), and a message of the user.
const sources = ['{"from":"2026-11-16","to":"2026-11-20","days":5,"total_eur":"10747.00","twr":"0.025091","benchmark_twr":"0.010000","max_drawdown":"-0.023463"}', "Valorise mon PEA au 20/11"];

test("accepts a number written in French style", () => {
  assert.deepEqual(unsupportedNumbers("Votre PEA vaut 10 747,00 € au 20/11/2026.", sources), []);
});

test("accepts the no-break spaces that French typography puts in thousands", () => {
  assert.deepEqual(unsupportedNumbers("Votre PEA vaut 10\u202f747,00\u00a0€.", sources), []);
});

test("accepts a fraction written as a percentage, with the requested decimals", () => {
  assert.deepEqual(unsupportedNumbers("Rendement : 2,5 % (2,51 % avec deux décimales).", sources), []);
  assert.deepEqual(unsupportedNumbers("Baisse maximale : -2,35 %.", sources), []);
});

test("rejects a number that no source explains", () => {
  assert.deepEqual(unsupportedNumbers("Votre PEA vaut 10 874,00 €.", sources), ["10 874,00 €"]);
  assert.deepEqual(unsupportedNumbers("Rendement : 2,7 %.", sources), ["2,7 %"]);
});

test("digits inside identifiers are not numbers", () => {
  const ids = ['[{"id":"3f1c2a7e-1b2c-4d5e-8f90-123456789abc","name":"PEA 2"}]'];
  assert.deepEqual(unsupportedNumbers("Cela fait 5 jours.", ids), ["5 jours"]); // no "5" hidden in the identifier, none in the name
});

test("the digits of an ISIN written in the answer are not numbers (found with a real model)", () => {
  assert.deepEqual(unsupportedNumbers("TotalEnergies (FR0000120271) : 100 titres, 6 142,00 €.", ['{"lines":[{"isin":"FR0000120271","quantity":"100","value_eur":"6142.00"}]}']), []);
});

test("an invented percentage is refused although its digits are the number of days or the day of a date", () => {
  // days = 5 and the dates 16 and 20 are in the sources: the old check let 5 %, 16 % and 20 % through.
  assert.deepEqual(unsupportedNumbers("Votre PEA gagne 5 %, puis 16 %, puis 20 %.", sources), ["5 %", "16 %", "20 %"]);
  assert.deepEqual(unsupportedNumbers("Du 16 au 20 novembre 2026, soit 5 jours.", sources), []);
});

test("still accepted: a true figure attached to the wrong measure (the check does not read meaning)", () => {
  assert.deepEqual(unsupportedNumbers("L'indice gagne 2,51 % et votre PEA 1,00 %.", sources), []);
});

test("a known weakness: the rounding is tolerant, \"3 %\" passes for 2.51 % (rounded to zero decimals)", () => {
  assert.deepEqual(unsupportedNumbers("Votre PEA gagne environ 3 %.", sources), []);
});
