import test from "node:test";
import assert from "node:assert/strict";
import Decimal from "decimal.js";
import { isWeekend, subtractBusinessDays } from "./dates.ts";
import { cashAt, portfolioSeries, positionsAt, priceAt, valuePortfolio } from "./valuation.ts";
import { maxDrawdown, performanceIndex, performanceSummary, sharpe, twr, volatility } from "./performance.ts";
import { parsePricesCsv, toPrices } from "./prices-csv.ts";
import { BNP, flows, prices, transactions, TTE } from "./demo-data.ts";

const d = (x: number | string) => new Decimal(x);
const series = (values: number[]) => values.map((v, i) => ({ date: `2026-11-${String(16 + i).padStart(2, "0")}`, value: d(v) }));

// Same expected values as the tests of the real project (src/lib/finance/*.test.ts).

test("calendar: weekends and business days", () => {
  assert.equal(isWeekend("2026-11-21"), true); // Saturday
  assert.equal(isWeekend("2026-11-23"), false); // Monday
  assert.equal(subtractBusinessDays("2026-11-23", 1), "2026-11-20"); // Monday -> Friday
  assert.equal(subtractBusinessDays("2026-11-20", 5), "2026-11-13");
});

test("priceAt takes the Friday price on a Monday, and refuses beyond 5 business days", () => {
  const p = [{ isin: TTE, date: "2026-11-20", close: d("61.42") }];
  assert.equal(priceAt(p, TTE, "2026-11-23").date, "2026-11-20");
  assert.throws(() => priceAt(p, TTE, "2026-11-30"), /Aucun cours/);
});

test("valuePortfolio sums quantity x close", () => {
  const v = valuePortfolio(
    [{ isin: "A", quantity: d(10) }, { isin: "B", quantity: d(3) }],
    [{ isin: "A", date: "2026-11-20", close: d("12.5") }, { isin: "B", date: "2026-11-20", close: d(100) }],
    "2026-11-20",
  );
  assert.equal(v.total.toString(), "425");
});

test("positions and cash accumulate the transactions up to the date", () => {
  const tx = [...transactions, { date: "2026-11-19", isin: TTE, quantity: d(-40), price: d(62) }];
  assert.deepEqual(positionsAt(tx, "2026-11-18").map((p) => `${p.isin}:${p.quantity}`), [`${TTE}:100`, `${BNP}:50`]);
  assert.deepEqual(positionsAt(tx, "2026-11-19").map((p) => `${p.isin}:${p.quantity}`), [`${TTE}:60`, `${BNP}:50`]);
  assert.equal(cashAt(tx, flows, "2026-11-17").toString(), "0"); // 9,500 deposited, 9,500 invested
  assert.equal(cashAt(tx, flows, "2026-11-19").toString(), "3480"); // + 1,000 deposited + 40 x 62 sold
});

test("TWR without flow: 100 -> 110 gives 0.10", () => {
  assert.equal(twr(series([100, 110])).toFixed(10), "0.1000000000");
});

test("TWR with a deposit of 50: 100 -> 110 then 160 -> 168 gives 0.155", () => {
  const r = twr([
    { date: "2026-11-02", value: d(100) },
    { date: "2026-11-03", value: d(110) },
    { date: "2026-11-04", value: d(168), flow: d(50) },
  ]);
  assert.equal(r.toFixed(4), "0.1550");
});

test("TWR starting from zero is an error, not a division by zero", () => {
  assert.throws(() => twr(series([0, 10])), /Valeur de début nulle/);
});

test("the demonstration PEA: series, TWR and index neutralize the deposit of 18/11", () => {
  const pts = portfolioSeries(transactions, flows, prices, "2026-11-01", "2026-11-30");
  assert.deepEqual(pts.map((p) => p.value.toString()), ["9500", "9655", "10405", "10770", "10747"]);
  assert.deepEqual(pts.map((p) => p.flow?.toString()), ["9500", "0", "1000", "0", "0"]);
  // 9655/9500 x 10405/(9655 + 1000) x 10770/10405 x 10747/10770 - 1
  assert.equal(twr(pts).toFixed(6), "0.025091");
  assert.deepEqual(performanceIndex(pts).map((p) => p.value.toFixed(2)), ["100.00", "101.63", "99.25", "102.73", "102.51"]);
  assert.equal(maxDrawdown(pts).toFixed(4), "-0.0235"); // 101.63 -> 99.25, not -0.21 % on the raw values
});

test("risk: max drawdown of -10 % and annualized volatility", () => {
  const pts = series([100, 110, 99, 120, 108]);
  assert.equal(maxDrawdown(pts).toFixed(4), "-0.1000"); // 110 -> 99
  assert.ok(volatility(pts).gt(1));
});

test("performance summary groups TWR, volatility, drawdown and Sharpe; short series give null", () => {
  const s = performanceSummary(series([100, 110, 99, 120, 108]));
  assert.equal(s.twr.toFixed(4), "0.0800");
  assert.equal(s.maxDrawdown.toFixed(4), "-0.1000");
  assert.equal(s.volatility?.toFixed(4), "2.4567");
  const short = performanceSummary(series([100, 101]));
  assert.equal(short.volatility, null);
  assert.equal(short.sharpe, null);
  assert.equal(s.shortPeriod, true); // 5 values: computed, but not meaningful once annualized
  assert.equal(performanceSummary(series(Array.from({ length: 20 }, (_, i) => 100 + (i % 3)))).shortPeriod, false);
});

test("portfolioSeries reports a stale price and a skipped day instead of hiding them", () => {
  const noWednesday = prices.filter((p) => !(p.isin === TTE && p.date === "2026-11-18"));
  const issues: string[] = [];
  const pts = portfolioSeries(transactions, flows, noWednesday, "2026-11-16", "2026-11-20", issues);
  assert.equal(pts.length, 5); // the 18th is valued with the price of the 17th: a day counted, with a 0 % move for that line
  assert.deepEqual(issues.length, 1);
  assert.match(issues[0], /^2026-11-18 : cours du 2026-11-17 repris/);

  const farAway = [...prices.filter((p) => p.date <= "2026-11-17"), { ...prices[0], date: "2026-11-30" }];
  const gaps: string[] = [];
  portfolioSeries(transactions, flows, farAway, "2026-11-16", "2026-11-30", gaps);
  assert.ok(gaps.some((x) => x.includes("jour sauté") && x.startsWith("2026-11-25")), gaps.join("|"));
});

test("portfolioSeries lets a real error go up: only a missing price skips a day", () => {
  const broken = [{ isin: TTE, date: "2026-11-16", close: "oops" as never }];
  assert.throws(() => portfolioSeries(transactions, flows, broken, "2026-11-16", "2026-11-16"), /DecimalError/);
});

test("a portfolio sold entirely makes the TWR fail loudly (a limit, not a result)", () => {
  const pts = [{ date: "2026-11-16", value: d(100) }, { date: "2026-11-17", value: d(0) }, { date: "2026-11-18", value: d(50) }];
  assert.throws(() => twr(pts), /Valeur de début nulle au 2026-11-18/);
});

test("Sharpe: arithmetic mean x 252 over the volatility; a flat series is an explicit error", () => {
  const expected = d(0.05).mul(252).div(d(0.005).sqrt().mul(Decimal.sqrt(252)));
  assert.equal(sharpe(series([100, 110, 110])).toFixed(6), expected.toFixed(6));
  assert.throws(() => sharpe(series([100, 100, 100])), /Volatilité nulle/);
});

test("CSV: keeps valid lines, lists rejected ones with the reason, accepts the decimal comma", () => {
  const { rows, rejected } = parsePricesCsv("2026-11-20;FR0000120271;61,42\r\nbad;line\n2026-11-20;US0378331005;228.1\n");
  assert.deepEqual(rows, [
    { date: "2026-11-20", isin: "FR0000120271", close: "61.42" },
    { date: "2026-11-20", isin: "US0378331005", close: "228.1" },
  ]);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].line, 2);
  assert.equal(rejected[0].content, "bad;line");
});

test("CSV: a price of zero, an impossible date and a malformed ISIN are rejected", () => {
  const { rows, rejected } = parsePricesCsv("2026-11-20;FR0000120271;0\n2026-02-30;FR0000120271;10\n2026-11-20;FR00001202;10");
  assert.equal(rows.length, 0);
  assert.equal(rejected.length, 3);
});

test("CSV: the price reaches Decimal as written, with no float in between", () => {
  const [p] = toPrices(parsePricesCsv("2026-11-20;FR0000120271;61,42").rows);
  assert.equal(p.close.toString(), "61.42");
  assert.equal(p.close.mul(120).toString(), "7370.4"); // 120 * 61.42 = 7370.400000000001 in floating point
});
