import type Decimal from "decimal.js";
import { allocation } from "./allocation.ts";
import { monthBounds } from "./dates.ts";
import { twr, performanceSummary, type PerformanceSummary } from "./performance.ts";
import { BENCHMARK, benchmarkSeries, cashAt, portfolioSeries, positionsAt, valuePortfolio } from "./valuation.ts";
import type { CashFlow, Instrument, Price, Transaction } from "./types.ts";
import type { ReportCommentary } from "./commentary.ts";

// Adapted from src/lib/report/monthly.ts of PortfolioLab. Differences: plain relative imports, and one
// addition marked "added here": the gap with the index.
export type MonthlyReport = {
  portfolioName: string; month: string; date: string;
  lines: { name: string; isin: string; quantity: Decimal; price: Decimal; value: Decimal; weight: Decimal }[];
  cash: Decimal; total: Decimal;
  byClass: { label: string; weight: Decimal }[];
  month_perf: PerformanceSummary | null;   // null if fewer than two quoted days in the month
  since_twr: Decimal | null;                // TWR since the start of the year or the first operation, whichever is later
  since_from: string | null;                // first day of that series: the label must say it, a young portfolio has no "since January 1st"
  benchmark_twr: Decimal | null;            // reference index over the same period as month_perf
  gap_vs_benchmark: Decimal | null;         // added here: month TWR minus index TWR, in fraction (0.015 = 1.5 points)
  commentary?: ReportCommentary;            // added by the AI
  validatedAt?: string;                     // date of the human review; absent = the commentary has not been reviewed
  issues: string[];                         // skipped days and stale prices found while building the series
};

/** Assembles the figures of a month (YYYY-MM): a pure function, no data access. */
export function buildMonthlyReport(portfolioName: string, month: string, transactions: Transaction[], flows: CashFlow[],
  prices: Price[], instruments: Instrument[]): MonthlyReport {
  const { from, to } = monthBounds(month);
  const issues: string[] = [];
  const points = portfolioSeries(transactions, flows, prices, from, to, issues);
  const date = points.at(-1)?.date ?? to;
  const v = valuePortfolio(positionsAt(transactions, date), prices, date);
  const cash = cashAt(transactions, flows, date);
  const alloc = allocation(v, cash, instruments);
  const since = portfolioSeries(transactions, flows, prices, `${month.slice(0, 4)}-01-01`, date, issues);
  const perf = points.length >= 2 ? performanceSummary(points) : null;
  const bench = perf ? benchmarkSeries(prices, BENCHMARK.isin, perf.from, perf.to) : [];
  const benchmark_twr = bench.length >= 2 ? twr(bench) : null;
  return {
    portfolioName, month, date,
    lines: v.lines.map((l) => ({
      name: instruments.find((i) => i.isin === l.isin)?.name ?? l.isin, isin: l.isin,
      quantity: l.quantity, price: l.price, value: l.value, weight: alloc.byLine.find((w) => w.key === l.isin)!.weight,
    })),
    cash, total: alloc.total,
    byClass: alloc.byClass.map((c) => ({ label: c.label, weight: c.weight })),
    month_perf: perf,
    since_twr: since.length >= 2 ? twr(since) : null,
    since_from: since.length >= 2 ? since[0].date : null,
    benchmark_twr,
    gap_vs_benchmark: perf && benchmark_twr ? perf.twr.sub(benchmark_twr) : null,
    issues: [...new Set(issues)],
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const fr = (d: Decimal, n = 2) => d.toFixed(n).replace(".", ",");
const pct = (d: Decimal | null) => (d ? `${fr(d.mul(100))} %` : "—");
const tooShort = (days: number) => `non significatif (${days} jours cotés : période trop courte pour annualiser)`;

/** Standalone HTML report (styles included): displayed in the app and archived as is. */
export function renderReportHtml(r: MonthlyReport): string {
  const rows = r.lines.map((l) =>
    `<tr><td>${esc(l.name)}</td><td>${l.quantity.toString()}</td><td>${fr(l.price)}</td><td class="n">${eur.format(l.value.toNumber())}</td><td class="n">${pct(l.weight)}</td></tr>`).join("");
  const p = r.month_perf;
  const perf = p
    ? `<table><tr><th>Période</th><td>${p.from} → ${p.to} (${p.days} jours cotés)</td></tr>
<tr><th>Rendement du mois (TWR)</th><td>${pct(p.twr)}</td></tr>
<tr><th>Indice de référence (${BENCHMARK.name})</th><td>${pct(r.benchmark_twr)}</td></tr>
<tr><th>Cumul depuis le ${r.since_from ?? "—"} (TWR)</th><td>${pct(r.since_twr)}</td></tr>
<tr><th>Max drawdown</th><td>${pct(p.maxDrawdown)}</td></tr>
<tr><th>Volatilité annualisée</th><td>${p.shortPeriod ? tooShort(p.days) : pct(p.volatility)}</td></tr>
<tr><th>Sharpe (taux sans risque supposé nul)</th><td>${p.shortPeriod ? tooShort(p.days) : p.sharpe ? fr(p.sharpe) : "—"}</td></tr></table>`
    : `<p>Pas assez de cours ce mois-ci pour calculer une performance.</p>`;
  const c = r.commentary;
  const comment = c
    ? `<h2>Commentaire</h2><p>${esc(c.synthese)}</p>
<h3>Points clés</h3><ul>${c.points_cles.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
<h3>Risques</h3><ul>${c.risques.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
<p class="note">Commentaire rédigé par l'IA à partir des chiffres ci-dessus, ${r.validatedAt ? `relu et validé le ${esc(r.validatedAt)}` : "non relu"}.</p>`
    : "";
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(r.portfolioName)} — rapport ${r.month}</title>
<style>body{font-family:Arial,sans-serif;color:#111;max-width:760px;margin:1.5rem auto;padding:0 1rem}h1{font-size:1.4rem}
table{border-collapse:collapse;width:100%;margin:.5rem 0 1.5rem}th,td{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left}.n{text-align:right}
.note{font-size:.8rem;color:#666}</style></head>
<body><h1>${esc(r.portfolioName)} — rapport mensuel ${r.month}</h1>
<h2>Composition au ${r.date}</h2>
<table><tr><th>Instrument</th><th>Quantité</th><th>Cours</th><th class="n">Valeur</th><th class="n">Poids</th></tr>${rows}
<tr><td>Trésorerie</td><td></td><td></td><td class="n">${eur.format(r.cash.toNumber())}</td><td></td></tr>
<tr><th colspan="3">Total</th><th class="n">${eur.format(r.total.toNumber())}</th><th></th></tr></table>
<p>Répartition par classe : ${r.byClass.map((x) => `${esc(x.label)} ${pct(x.weight)}`).join(" · ")}</p>
<h2>Performance</h2>${perf}${comment}
${r.issues.length ? `<p class="note">Données à vérifier :</p><ul class="note">${r.issues.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
<p class="note">Généré par PortfolioLab. Le rendement est pondéré dans le temps : les versements et retraits sont neutralisés.
Les performances passées ne préjugent pas des performances futures. Document informatif, qui ne constitue pas un conseil en investissement.</p>
</body></html>`;
}
