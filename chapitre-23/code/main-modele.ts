import Decimal from "decimal.js";
import { chooseEngine } from "./engine.ts";
import { portfolioSeries } from "./valuation.ts";
import { twr } from "./performance.ts";
import { flows, prices, transactions } from "./demo-data.ts";

// Section 23.1: what happens when a model is asked for the return itself. Not part of the product; one question, asked N times.
const points = portfolioSeries(transactions, flows, prices, "2026-11-16", "2026-11-20");
const truth = twr(points).mul(100).toFixed(2);
const table = points.map((p) => `${p.date} : valeur en fin de journée ${p.value.toFixed(2)} EUR, versement du jour ${(p.flow ?? new Decimal(0)).toFixed(2)} EUR`).join("\n");
const system = "Tu calcules le rendement pondéré dans le temps (TWR) d'un portefeuille. Réponds par une phrase courte avec le pourcentage final à deux décimales.";
const question = `Valeurs quotidiennes (le versement du jour est reçu en début de journée ; la valeur est celle de fin de journée) :\n${table}\nQuel est le TWR de la période ?`;
console.log(question + `\n\nValeur calculée par le code : ${truth} %\n`);

const engine = chooseEngine([]);
const runs = Number(process.env.RUNS ?? 5);
for (let i = 1; i <= runs; i++) {
  const t = Date.now();
  const answer = (await engine(system, [{ role: "user", content: question }])).replace(/\s+/g, " ").trim();
  console.log(`Essai ${i} (${((Date.now() - t) / 1000).toFixed(1)} s) : ${answer}`);
}
