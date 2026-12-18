import test from "node:test";
import assert from "node:assert/strict";
import Decimal from "decimal.js";
import { simulated, type Engine, type Message } from "./engine.ts";
import { buildMonthlyReport, renderReportHtml } from "./monthly.ts";
import { portfolioSeries } from "./valuation.ts";
import { commentate, factsOf, type ReportCommentary } from "./commentary.ts";
import { findAdvice, findUnsupportedNumbers, jsonQuantities, quantitiesOf } from "./checks.ts";

const d = (v: number) => new Decimal(v);
const TTE = "FR0000120271", MSCI = "IE00B4L5Y983";
// Same data as src/lib/report/monthly.test.ts of the real project.
const transactions = [{ date: "2026-11-02", isin: TTE, quantity: d(10), price: d(60) }];
const flows = [{ date: "2026-11-02", amount: d(700) }]; // 600 invested, 100 kept as cash
const instruments = [{ isin: TTE, name: "TotalEnergies", assetClass: "Action" }];
const prices = [
  { isin: TTE, date: "2026-10-30", close: d(50) },
  { isin: TTE, date: "2026-11-02", close: d(60) },
  { isin: TTE, date: "2026-11-03", close: d(66) },
  { isin: MSCI, date: "2026-11-02", close: d(100) },
  { isin: MSCI, date: "2026-11-03", close: d(102) },
];
const report = () => buildMonthlyReport("PEA", "2026-11", transactions, flows, prices, instruments);

const reply = (synthese: string, points_cles: string[] = [], risques: string[] = []) => JSON.stringify({ synthese, points_cles, risques });

function recorder(script: string[]) {
  const seen: Message[][] = [];
  const systems: string[] = [];
  const inner = simulated(script);
  const engine: Engine = async (system, messages) => {
    seen.push([...messages]);
    systems.push(system);
    return inner(system, messages);
  };
  return { engine, seen, systems };
}

test("the report values at the last quoted day, with cash, performance, index and allocation", () => {
  const r = report();
  assert.equal(r.date, "2026-11-03");
  assert.equal(r.total.toFixed(2), "760.00"); // 10 x 66 + 100
  assert.equal(r.month_perf?.twr.toFixed(4), "0.0857"); // 760 / 700 - 1
  assert.equal(r.benchmark_twr?.toFixed(4), "0.0200");
  assert.equal(r.gap_vs_benchmark?.toFixed(4), "0.0657");
  assert.deepEqual(r.byClass.map((c) => c.label), ["Action", "Trésorerie"]);
});

test("without enough prices, no performance and a clear sentence in the HTML", () => {
  const r = buildMonthlyReport("PEA", "2026-11", transactions, flows, prices.slice(0, 2), instruments);
  assert.equal(r.month_perf, null);
  assert.equal(r.gap_vs_benchmark, null);
  assert.match(renderReportHtml(r), /Pas assez de cours/);
});

test("the HTML shows the figures and the commentary, and escapes every text", () => {
  const r = buildMonthlyReport("<PEA & Co>", "2026-11", transactions, flows, prices, instruments);
  r.commentary = { synthese: "Hausse de 8,57 % <b>", points_cles: ["TotalEnergies +10 %"], risques: ["Concentration : une seule ligne"] };
  const html = renderReportHtml(r);
  assert.match(html, /&lt;PEA &amp; Co&gt;/);
  assert.match(html, /8,57 %/);
  assert.match(html, /760,00\s€/);
  assert.match(html, /Hausse de 8,57 % &lt;b&gt;/);
});

test("a young portfolio is not said to have a return 'since January 1st': the label gives the real first day", () => {
  const r = report();
  assert.equal(r.since_from, "2026-11-02"); // the portfolio starts on 2 November, not on 1 January
  const facts = factsOf(r);
  assert.ok(facts.includes("cumul depuis le 2026-11-02 : 8.57 %"), facts);
  assert.ok(!facts.includes("1er janvier"));
  assert.match(renderReportHtml(r), /Cumul depuis le 2026-11-02/);
});

test("the facts given to the model carry every figure it may quote", () => {
  const facts = factsOf(report());
  for (const expected of ["760.00", "8.57 %", "2.00 %", "6.57 points", "(2 jours cotés)", "100.00 €"]) assert.ok(facts.includes(expected), expected);
});

test("numbers are compared by value, whatever the spelling, and typed by their unit", () => {
  assert.deepEqual(quantitiesOf("10\u00a0747,00 € ; 10747.00 euros ; 10\u202f747,0 €").map((q) => [q.kind, q.value]),
    [["eur", "10747"], ["eur", "10747"], ["eur", "10747"]]);
  assert.deepEqual(quantitiesOf("2,50 % et 2.5 points").map((q) => [q.kind, q.value]), [["pct", "2.5"], ["pct", "2.5"]]);
  assert.deepEqual(quantitiesOf("sur 5 jours cotés, 3 lignes").map((q) => [q.kind, q.value]), [["days", "5"], ["plain", "3"]]);
});

test("dates are numbers of their own kind: ISO, 'du 16 au 20 novembre', 1er janvier, 20/11/2026", () => {
  assert.deepEqual(quantitiesOf("du 2026-11-16 au 2026-11-20").map((q) => [q.kind, q.value]),
    [["date", "11-16"], ["year", "2026"], ["date", "11-20"], ["year", "2026"]]);
  assert.deepEqual(quantitiesOf("du 16 au 20 novembre 2026, depuis le 1er janvier, le 20/11").map((q) => [q.kind, q.value]),
    [["date", "11-16"], ["year", "2026"], ["date", "11-20"], ["date", "01-01"], ["date", "11-20"]]);
});

test("a JSON tool result gets its units from the names of its keys, and identifiers give no number", () => {
  const q = jsonQuantities('{"id":"3f1c2a7e-1b2c","total_eur":"10747.00","twr":"0.0251","max_drawdown":"-0.0235","weight_pct":"57.15","days":5,"date":"2026-11-20"}');
  assert.deepEqual(q.map((x) => [x.kind, x.value]),
    [["eur", "10747"], ["pct", "2.51"], ["pct", "2.35"], ["pct", "57.15"], ["days", "5"], ["date", "11-20"], ["year", "2026"]]);
});

test("a figure copied in French format is accepted, the sign is ignored", () => {
  const facts = "valeur : 10747.00 € ; max drawdown : -2.35 % ; TWR : 2.51 %";
  assert.deepEqual(findUnsupportedNumbers("Valeur de 10 747,00 € ; baisse de 2,35 % ; hausse de 2,51 %.", facts), []);
});

test("a rounded, invented or recomputed figure is refused", () => {
  const facts = "TWR : 2.51 % ; indice : 1.00 %";
  assert.deepEqual(findUnsupportedNumbers("Hausse de 2,5 %.", facts), ["2,5 %"]);
  assert.deepEqual(findUnsupportedNumbers("Hausse de 2,51 % et de 4,8 % par an.", facts), ["4,8 %"]);
  assert.deepEqual(findUnsupportedNumbers("Écart de 1,51 point.", facts), ["1,51 point"]); // computed by the model: not allowed
});

// The weakness of the first version of this check (chapter 24.4): the facts hold dates and a duration, so the
// numbers 5, 11, 16 and 20 were "known" and a plausible invented percentage got through.
const calendarFacts = "Période mesurée : du 2026-11-16 au 2026-11-20 (5 jours cotés). Cumul depuis le 2026-11-16 : 2.51 %.";

test("an invented percentage is refused even when its digits appear as a date or a duration in the facts", () => {
  const invented = "Le portefeuille progresse de 11 %, soit 5 % par semaine, 16 % sur 20 jours.";
  assert.deepEqual(findUnsupportedNumbers(invented, calendarFacts), ["11 %", "5 %", "16 %", "20 jours"]);
});

test("the dates, the duration and the figures of the facts are still accepted with their own unit", () => {
  assert.deepEqual(findUnsupportedNumbers("Du 16 au 20 novembre 2026 (5 jours cotés), 2,51 % depuis le 16 novembre.", calendarFacts), []);
});

test("what the check still lets through: a true figure attached to the wrong line, and a wrong direction", () => {
  const facts = "TotalEnergies 61.42 € (57.15 %) ; BNP Paribas 72.10 € (33.54 %) ; TWR : 2.51 %";
  assert.deepEqual(findUnsupportedNumbers("BNP Paribas pèse 57,15 % et le portefeuille perd 2,51 %.", facts), []);
});

test("advice is detected with its accents and any case, not inside another word", () => {
  assert.deepEqual(findAdvice("Vous devriez agir ; ALLÉGEZ TotalEnergies."), ["vous devriez", "allégez"]);
  assert.deepEqual(findAdvice("Un mot comme invendez ou surachetez n'est pas une consigne."), []);
});

test("a correct commentary is accepted at the first attempt", async () => {
  const good = reply("Le portefeuille progresse de 8,57 % contre 2,00 % pour l'indice.", [], ["Une seule ligne : 100,00 € de trésorerie."]);
  const { engine, seen } = recorder([good]);
  const c: ReportCommentary = await commentate(report(), engine);
  assert.equal(seen.length, 1);
  assert.match(c.synthese, /8,57 %/);
});

test("an invented figure is sent back to the model with the reason, then the corrected reply is accepted", async () => {
  const { engine, seen } = recorder([reply("Hausse de 9 %."), reply("Hausse de 8,57 %.")]);
  const c = await commentate(report(), engine);
  assert.match(c.synthese, /8,57/);
  assert.equal(seen.length, 2);
  assert.match(seen[1].at(-1)!.content, /nombres absents des chiffres calculés : 9/);
  assert.equal(seen[1].at(-2)?.role, "assistant"); // the refused reply is part of the conversation
});

test("the model is shown the facts and the rule, and never has to compute", async () => {
  const { engine, seen, systems } = recorder([reply("Hausse de 8,57 %.")]);
  await commentate(report(), engine);
  assert.match(seen[0][0].content, /Rendement du mois \(TWR\) : 8\.57 %/);
  assert.match(systems[0], /n'en calcule aucun autre/);
  assert.match(systems[0], /aucun conseil d'investissement/);
});

test("a reply that breaks the schema or is not JSON is refused like the others", async () => {
  const { engine, seen } = recorder(["Voici mon avis.", JSON.stringify({ synthese: "ok", points_cles: ["a", "b", "c", "d", "e"], risques: [] }), reply("Hausse de 8,57 %.")]);
  await commentate(report(), engine);
  assert.match(seen[1].at(-1)!.content, /JSON illisible/);
  assert.match(seen[2].at(-1)!.content, /points_cles/);
});

test("after the allowed number of attempts, an error is thrown and no commentary is attached", async () => {
  const engine = simulated(Array(5).fill(reply("Hausse de 12 %.")));
  const r = report();
  await assert.rejects(commentate(r, engine, 3), /commentaire impossible/);
  assert.equal(r.commentary, undefined);
  assert.doesNotMatch(renderReportHtml(r), /Commentaire<\/h2>/);
});

test("the commentary is called reviewed only when a review date exists", () => {
  const r = report();
  r.commentary = { synthese: "Hausse de 8,57 %.", points_cles: [], risques: [] };
  const unreviewed = renderReportHtml(r);
  assert.match(unreviewed, /non relu/);
  assert.doesNotMatch(unreviewed, /validé/);
  r.validatedAt = "2026-12-01";
  assert.match(renderReportHtml(r), /relu et validé le 2026-12-01/);
});

test("volatility and Sharpe over a short period are not shown as figures, and the report says why", () => {
  const html = renderReportHtml(report());
  assert.match(html, /non significatif \(2 jours cotés : période trop courte pour annualiser\)/);
  assert.match(factsOf(report()), /volatilité annualisée : non significative \(période trop courte pour annualiser\)/);
});

test("the report states that it is not investment advice", () => {
  assert.match(renderReportHtml(report()), /ne constitue pas un conseil en investissement/);
  assert.match(renderReportHtml(report()), /ne préjugent pas des performances futures/);
});

test("stale prices and skipped days are reported in the HTML instead of being hidden", () => {
  // Prices on 02/11 and 03/11, then nothing until 12/11: 04/11 to 10/11 reuse the price of the 3rd (a zero move
  // each), 11/11 is more than five business days away and is skipped.
  const gapPrices = [...prices.filter((p) => p.isin === TTE), { isin: TTE, date: "2026-11-12", close: d(70) }];
  const r = buildMonthlyReport("PEA", "2026-11", transactions, flows, gapPrices, instruments);
  assert.ok(r.issues.some((x) => x.startsWith("2026-11-04") && x.includes("variation nulle")), r.issues.join("|"));
  assert.ok(r.issues.some((x) => x.startsWith("2026-11-11") && x.includes("jour sauté")), r.issues.join("|"));
  assert.match(renderReportHtml(r), /Données à vérifier/);
});

test("an error that is not a missing price is not swallowed by the series", () => {
  assert.throws(() => portfolioSeries(transactions, flows, [{ isin: TTE, date: "2026-11-02", close: "oops" as never }], "2026-11-02", "2026-11-02"), /DecimalError/);
});

test("a label glued to a letter (T4) is not a quantity, but a figure next to it still is", () => {
  const facts = "TWR : 2.51 %";
  assert.deepEqual(findUnsupportedNumbers("Les résultats du T4 montrent 2,51 %.", facts), []);
  assert.deepEqual(findUnsupportedNumbers("Les résultats du T40 et du S2 montrent 3,2 %.", facts), ["3,2 %"]);
});
