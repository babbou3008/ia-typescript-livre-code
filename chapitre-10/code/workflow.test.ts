import test from "node:test";
import assert from "node:assert/strict";
import { simulated, type Engine, type Message } from "./engine.ts";
import { foreignNumbers, retry, route, runMany, runReport, StepError, valuate } from "./workflow.ts";

const NOTICE = "ACHAT 120 TOTALENERGIES FR0000120271 AU COURS DE 61,42 EUR";
const GOOD = '{"isin":"FR0000120271","quantity":120,"price":"61.42"}';
const COMMENT = "Votre ligne de 120 titres, cotée 61,42 €, vaut 7 370,40 €.";

// A recorder: counts the calls and keeps what the engine received.
function recorder(script: string[]) {
  const inner = simulated(script);
  const seen: Message[][] = [];
  const engine: Engine = async (system, messages) => {
    seen.push([...messages]);
    return inner(system, messages);
  };
  return { engine, seen };
}

test("the chain runs extract, valuate, write, in this order", async () => {
  const log: string[] = [];
  const state = await runReport({ notice: NOTICE }, { extractor: simulated([GOOD]), writer: simulated([COMMENT]) }, (l) => log.push(l));
  assert.deepEqual(log, ["extract : ok", "valuate : ok", "write : ok"]);
  assert.equal(state.valuation?.value, "7370.40");
  assert.equal(state.comment, COMMENT);
});

test("the value is computed by code, exactly", () => {
  assert.equal(valuate({ isin: "FR0000120271", quantity: 3, price: "0.1" }).value, "0.30"); // 0.1 * 3 is 0.30000000000000004 in floating point
});

test("an invalid quantity stops the workflow at the extraction, and the writer is never called", async () => {
  const writer = recorder([]);
  const bad = '{"isin":"FR0000120271","quantity":"environ 120","price":"61.42"}';
  await assert.rejects(
    runReport({ notice: NOTICE }, { extractor: simulated([bad]), writer: writer.engine }),
    (e: unknown) => e instanceof StepError && e.step === "extract" && /quantity/.test(e.detail),
  );
  assert.equal(writer.seen.length, 0);
});

test("an invalid ISIN and a negative price are refused too", async () => {
  for (const bad of ['{"isin":"FR12","quantity":1,"price":"61.42"}', '{"isin":"FR0000120271","quantity":1,"price":"-5"}', "pas de JSON"]) {
    await assert.rejects(runReport({ notice: NOTICE }, { extractor: simulated([bad]), writer: simulated([]) }), StepError);
  }
});

test("invalid data is not retried: the extractor is called once", async () => {
  const extractor = recorder(['{"isin":"x","quantity":1,"price":"1"}', GOOD]);
  await assert.rejects(runReport({ notice: NOTICE }, { extractor: extractor.engine, writer: simulated([]) }));
  assert.equal(extractor.seen.length, 1);
});

test("a transient error is retried", async () => {
  let calls = 0;
  const result = await retry(async () => {
    if (++calls < 3) throw new Error("503");
    return "ok";
  });
  assert.equal(result, "ok");
  assert.equal(calls, 3);
});

test("a comment with an invented number is sent back to the writer, with the reason", async () => {
  const writer = recorder(["Votre ligne vaut 7 400 €.", COMMENT]);
  const state = await runReport({ notice: NOTICE }, { extractor: simulated([GOOD]), writer: writer.engine });
  assert.equal(state.comment, COMMENT);
  assert.match(writer.seen[1].at(-1)!.content, /7 400/);
});

test("a writer that keeps inventing numbers stops the workflow at the write step", async () => {
  const writer = simulated(["Cela vaut 9 999 €.", "Cela vaut 8 888 €."]);
  await assert.rejects(
    runReport({ notice: NOTICE }, { extractor: simulated([GOOD]), writer }),
    (e: unknown) => e instanceof StepError && e.step === "write",
  );
});

test("foreignNumbers ignores the ISIN and accepts French formats", () => {
  assert.deepEqual(foreignNumbers("FR0000120271 : 7 370,40 € pour 120 titres", ["120", "61.42", "7370.40"]), []);
  assert.deepEqual(foreignNumbers("12 titres", ["120"]), ["12"]);
});

test("after a failure, the resume skips the steps already done", async () => {
  const extractor = recorder([GOOD]);
  const down: Engine = async () => { throw new Error("503"); };
  let saved;
  try {
    await runReport({ notice: NOTICE }, { extractor: extractor.engine, writer: down });
  } catch (e) {
    saved = (e as StepError).state;
  }
  assert.equal(saved?.valuation?.value, "7370.40");
  const state = await runReport(saved!, { extractor: extractor.engine, writer: simulated([COMMENT]) });
  assert.equal(state.comment, COMMENT);
  assert.equal(extractor.seen.length, 1); // not called again
});

test("one failing notice does not stop the others", async () => {
  const { done, failed } = await runMany(["a", "b", "c"], (i) => ({
    extractor: simulated([i === 1 ? "pas de JSON" : GOOD]),
    writer: simulated([COMMENT]),
  }));
  assert.equal(done.length, 2);
  assert.deepEqual(failed.map((f) => [f.index, f.step]), [[1, "extract"]]);
});

test("the notices really run at the same time", async () => {
  const slow = (reply: string): Engine => async () => {
    await new Promise((r) => setTimeout(r, 100));
    return reply;
  };
  const started = Date.now();
  const { done } = await runMany(["a", "b", "c"], () => ({ extractor: slow(GOOD), writer: slow(COMMENT) }));
  assert.equal(done.length, 3);
  assert.ok(Date.now() - started < 450, "sequentially, it would take about 600 ms");
});

test("routing: the code picks the handler, an unknown category is an error", async () => {
  const handlers = { perf: async () => "performance", frais: async () => "frais" };
  assert.equal(await route("?", simulated(["Frais."]), handlers), "frais");
  await assert.rejects(route("?", simulated(["Météo"]), handlers), /catégorie inconnue/);
});

test("routing: an accented reply still matches an unaccented key (found with a real model: \"Marché\" became \"march\")", async () => {
  assert.equal(await route("?", simulated(["Marché."]), { marche: async () => "marché" }), "marché");
});

test("foreignNumbers accepts every thousands separator, including the one written by toLocaleString('fr-FR')", () => {
  const facts = ["120", "61.42", "7370.40"];
  const written = (7370.4).toLocaleString("fr-FR", { minimumFractionDigits: 2 });
  assert.match(written, /^7\s370,40$/); // whatever the space is, it is not a plain digit
  for (const space of [" ", " ", " ", " ", written[1]]) {
    assert.deepEqual(foreignNumbers(`Valeur 7${space}370,40 € pour 120 titres`, facts), [], `U+${space.charCodeAt(0).toString(16)}`);
  }
  assert.deepEqual(foreignNumbers(`Valeur ${written} €`, facts), []);
});

test("foreignNumbers still refuses a wrong number written with a thousands separator", () => {
  assert.deepEqual(foreignNumbers("Valeur 7 380,40 €", ["7370.40"]), ["7 380,40"]);
});
