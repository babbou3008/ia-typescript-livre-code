import { simulated } from "./engine.ts";
import { commentate, factsOf } from "./commentary.ts";
import { findUnsupportedNumbers } from "./checks.ts";
import { buildMonthlyReport, renderReportHtml } from "./monthly.ts";
import { flows, instruments, prices, transactions } from "./demo-data.ts";

const report = buildMonthlyReport("PEA de démonstration", "2026-11", transactions, flows, prices, instruments);
const reply = (synthese: string, points_cles: string[] = [], risques: string[] = []) => JSON.stringify({ synthese, points_cles, risques });

// 1. A model that keeps inventing: three refusals, then the report goes out without commentary.
const stubborn = simulated([
  reply("Le portefeuille gagne 2,51 % ; vous devriez renforcer TotalEnergies.", ["Dividende attendu de 3,2 %."]),
  "Voici mon commentaire : le portefeuille a très bien performé ce mois-ci.",
  reply("Le portefeuille progresse de plus de 3 % et dépasse largement l'indice."),
]);
try {
  report.commentary = await commentate(report, stubborn, 3, console.log);
} catch (e) {
  console.log(`Abandon : ${(e as Error).message}`);
}
const html = renderReportHtml(report);
console.log(`Rapport rendu sans commentaire : ${!html.includes("<h2>Commentaire</h2>")}, chiffres présents : ${html.includes("2,51 %")}`);

// 2. What the control does not see: every number exists, but one is attached to the wrong line.
const wrong = simulated([reply("TotalEnergies représente 33,54 % de la valeur totale, et le portefeuille perd 2,51 % sur le mois.")]);
const accepted = await commentate(report, wrong);
console.log(`\nAcceptée, et pourtant fausse : ${accepted.synthese}`);

// 3. Invented percentages whose digits exist elsewhere in the facts: 5 (days), 16 and 20 (dates). Typed by their unit, they are refused.
const plausible = "Le portefeuille progresse de 11 %, soit 5 % par semaine, 16 % sur 20 jours.";
console.log(`\nPourcentages inventés refusés : ${findUnsupportedNumbers(plausible, factsOf(report)).join(" ; ")}`);
