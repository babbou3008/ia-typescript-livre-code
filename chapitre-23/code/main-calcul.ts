import Decimal from "decimal.js";
import { cashAt, portfolioSeries, positionsAt, valuePortfolio } from "./valuation.ts";
import { maxDrawdown, performanceIndex, performanceSummary, twr } from "./performance.ts";
import { flows, prices, transactions } from "./demo-data.ts";

const eur = (d: Decimal) => `${d.toFixed(2)} EUR`;
const pct = (d: Decimal) => `${d.mul(100).toFixed(2)} %`;

// 1. Valuation at the end of the week: securities, then cash.
const v = valuePortfolio(positionsAt(transactions, "2026-11-20"), prices, "2026-11-20");
for (const l of v.lines) console.log(`${l.isin}  ${l.quantity} x ${l.price} = ${eur(l.value)}`);
const cash = cashAt(transactions, flows, "2026-11-20");
console.log(`Titres ${eur(v.total)} + trésorerie ${eur(cash)} = ${eur(v.total.add(cash))}`);

// 2. The daily series, with the deposit of the day.
const points = portfolioSeries(transactions, flows, prices, "2026-11-16", "2026-11-20");
console.log("\nDate        Valeur        Versement  Indice base 100");
const index = performanceIndex(points);
points.forEach((p, i) => console.log(`${p.date}  ${p.value.toFixed(2).padStart(10)}  ${(p.flow ?? new Decimal(0)).toFixed(2).padStart(10)}  ${index[i].value.toFixed(2).padStart(10)}`));

// 3. Performance: the naive return against the time-weighted return.
const first = points[0].value, last = points.at(-1)!.value;
console.log(`\nRendement naïf (dernière valeur / première - 1) : ${pct(last.div(first).sub(1))}`);
console.log(`Rendement pondéré dans le temps (TWR)           : ${pct(twr(points))}`);

// 4. Risk. Five values are far too few for a real volatility: this is a demonstration.
const s = performanceSummary(points);
console.log(`Volatilité annualisée : ${pct(s.volatility!)}`);
console.log(`Max drawdown          : ${pct(s.maxDrawdown)} (sur les valeurs brutes, on lirait ${pct(maxDrawdown(points.map((p) => ({ date: p.date, value: p.value }))))})`);
console.log(`Sharpe                : ${s.sharpe!.toFixed(2)}`);
if (s.shortPeriod) console.log(`ATTENTION : ${s.days} valeurs seulement, période trop courte pour annualiser. Volatilité et Sharpe n'ont ici aucune valeur.`);
