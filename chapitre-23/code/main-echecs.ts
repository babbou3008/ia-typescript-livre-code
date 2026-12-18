import Decimal from "decimal.js";
import { portfolioSeries, positionsAt, valuePortfolio } from "./valuation.ts";
import { twr } from "./performance.ts";
import { flows, prices, transactions, TTE } from "./demo-data.ts";

const attempt = (label: string, fn: () => unknown) => {
  try {
    console.log(`${label} : ${fn()}`);
  } catch (e) {
    console.log(`${label} : ERREUR, ${(e as Error).message}`);
  }
};

// 1. Ten days after the last price: refuse rather than value at a stale price.
attempt("Valorisation au 30/11", () => valuePortfolio(positionsAt(transactions, "2026-11-30"), prices, "2026-11-30").total);
// 2. The Sunday after the last price (a Friday): the Friday price is accepted, it is less than 5 business days old.
attempt("Valorisation au 22/11", () => valuePortfolio(positionsAt(transactions, "2026-11-22"), prices, "2026-11-22").total);
// 3. A series that starts at zero: a return is not defined.
attempt("TWR depuis 0", () => twr([{ date: "2026-11-16", value: new Decimal(0) }, { date: "2026-11-17", value: new Decimal(10) }]));

// 4. The same sum, in floating point and in exact decimal.
let float = 0;
let exact = new Decimal(0);
for (let i = 0; i < 1000; i++) {
  float += 0.1;
  exact = exact.add("0.1");
}
console.log(`1000 additions de 0,1 en flottant : ${float} (égal à 100 ? ${float === 100})`);
console.log(`1000 additions de 0,1 en décimal  : ${exact} (égal à 100 ? ${exact.eq(100)})`);
console.log(`120 x 61,42 en flottant : ${120 * 61.42} ; en décimal : ${new Decimal(120).mul("61.42")}`);

// 5. A series with a hole: the 18th has no price for TotalEnergies. The engine still builds the series, but says what it did.
const issues: string[] = [];
const hole = prices.filter((p) => !(p.isin === TTE && p.date === "2026-11-18"));
const pts = portfolioSeries(transactions, flows, hole, "2026-11-16", "2026-11-20", issues);
console.log(`\nSérie avec un cours manquant : ${pts.length} jours`);
issues.forEach((i) => console.log(`  à vérifier : ${i}`));
