import { writeFileSync } from "node:fs";
import { simulated } from "./engine.ts";
import { commentate, factsOf } from "./commentary.ts";
import { buildMonthlyReport, renderReportHtml } from "./monthly.ts";
import { flows, instruments, prices, transactions } from "./demo-data.ts";

// 1. The code computes the whole report.
const report = buildMonthlyReport("PEA de démonstration", "2026-11", transactions, flows, prices, instruments);
console.log("Ce que reçoit le modèle :\n" + factsOf(report) + "\n");

// 2. The (simulated) model writes the commentary. The first reply rounds a figure and invents another one.
const engine = simulated([
  JSON.stringify({
    synthese: "Le portefeuille progresse de 2,5 % sur le mois, contre 1,00 % pour l'indice, et pèse 10 747,00 €.",
    points_cles: ["La hausse annuelle atteint 4,8 % depuis le début de l'année."],
    risques: ["TotalEnergies représente 57,15 % de la valeur totale."],
  }),
  JSON.stringify({
    synthese: "Sur la période du 16 au 20 novembre (5 jours cotés), le portefeuille progresse de 2,51 % contre 1,00 % pour l'indice, soit un écart de 1,51 points. Sa valeur atteint 10 747,00 €.",
    points_cles: ["Le cumul depuis le 2026-11-16 est de 2,51 %.", "BNP Paribas pèse 33,54 % du portefeuille."],
    risques: ["TotalEnergies représente 57,15 % de la valeur totale : la concentration est élevée.", "Le max drawdown du mois est de -2,35 %."],
  }),
]);
report.commentary = await commentate(report, engine, 3, console.log);

// 3. The report is rendered; here, a human would read the commentary before archiving (chapter 17).
const html = renderReportHtml(report);
writeFileSync("rapport-2026-11.html", html);
console.log(`\nRapport écrit : rapport-2026-11.html (${html.length} caractères)\n`);
console.log(html.slice(html.indexOf("<h2>Commentaire</h2>"), html.indexOf('<p class="note">Généré')));
