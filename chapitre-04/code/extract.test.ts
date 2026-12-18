import test from "node:test";
import assert from "node:assert/strict";
import { simulated } from "./engine.ts";
import { extract, checkEvidence, Notice } from "./extract.ts";

const avis = "ACHAT 120 TOTALENERGIES FR0000120271 au cours de 61,42 EUR.";
const good = '{"isin":"FR0000120271","quantity":120,"price":61.42,"evidence":"ACHAT 120 TOTALENERGIES FR0000120271 au cours de 61,42 EUR"}';

test("accepts a correct reply, even with text around it", async () => {
  const r = await extract(avis, simulated([`Voici : ${good} Bonne journée.`]));
  assert.equal(r.quantity, 120);
});

test("retries after a number sent as text", async () => {
  const r = await extract(avis, simulated([good.replace("120,", '"120",'), good]));
  assert.equal(r.quantity, 120);
});

test("refuses a quantity that the quote does not support", async () => {
  const wrong = good.replace('"quantity":120', '"quantity":130');
  await assert.rejects(extract(avis, simulated([wrong]), 1), /la quantité n'est pas dans la citation/);
});

test("refuses a quote that is not in the text", async () => {
  const invented = good.replace("ACHAT 120", "VENTE 120");
  await assert.rejects(extract(avis, simulated([invented]), 1), /la citation ne figure pas/);
});

test("refuses a truncated reply", async () => {
  await assert.rejects(extract(avis, simulated([good.slice(0, 60)]), 1), /JSON illisible/);
});

test("gives up after the allowed attempts", async () => {
  await assert.rejects(extract(avis, simulated(["n'importe quoi", "encore"]), 2), /extraction impossible/);
});

test("understands the French spellings of numbers", () => {
  const n = Notice.parse({ isin: "FR0000120271", quantity: 1200, price: 61.4, evidence: "ACHAT 1 200 TOTAL FR0000120271 à 61,4" });
  assert.deepEqual(checkEvidence(n, "ACHAT 1 200 TOTAL FR0000120271 à 61,4"), []);
});

test("does not take 120 for 1200", () => {
  const n = Notice.parse({ isin: "FR0000120271", quantity: 120, price: 61.42, evidence: "ACHAT 1200 TOTAL FR0000120271 à 61,42" });
  assert.deepEqual(checkEvidence(n, "ACHAT 1200 TOTAL FR0000120271 à 61,42"), ["la quantité n'est pas dans la citation"]);
});

test("accepts a price written with a trailing zero (33,10 and 1 234,50)", () => {
  const a = Notice.parse({ isin: "FR0000120628", quantity: 50, price: 33.1, evidence: "ACHAT 50 AXA FR0000120628 au cours de 33,10 EUR" });
  assert.deepEqual(checkEvidence(a, a.evidence), []);
  const b = Notice.parse({ isin: "FR0000120073", quantity: 1200, price: 1234.5, evidence: "VENTE 1\u00a0200 AIR LIQUIDE FR0000120073 au cours de 1\u00a0234,50 EUR" });
  assert.deepEqual(checkEvidence(b, b.evidence), []);
});
