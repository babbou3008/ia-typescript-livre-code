import { z } from "zod";
import type Decimal from "decimal.js";
import { extractJson, type Engine, type Message } from "./engine.ts";
import { BENCHMARK } from "./valuation.ts";
import type { MonthlyReport } from "./monthly.ts";
import { findAdvice, findUnsupportedNumbers } from "./checks.ts";

/** The commentary written by the AI: a structured output, validated by this schema.
 *  Same schema as src/lib/report/commentary.ts of PortfolioLab. */
export const ReportCommentary = z.object({
  synthese: z.string().describe("Deux à quatre phrases factuelles sur le mois, chiffres cités tels quels"),
  points_cles: z.array(z.string()).max(4).describe("Faits marquants : performance, écart à l'indice, plus forte ligne"),
  risques: z.array(z.string()).max(3).describe("Risques observés : concentration, volatilité, drawdown"),
});
export type ReportCommentary = z.infer<typeof ReportCommentary>;

const pct = (d: Decimal | null) => (d ? `${d.mul(100).toFixed(2)} %` : "non disponible");
// Volatility measured on a few days says nothing about a year: the model is not given the figure, only the reason.
const SHORT = "non significative (période trop courte pour annualiser)";

/** Everything the model may quote, already computed. The block is built from the report and nothing else.
 *  Adapted from commentaryRequest in src/lib/report/ai.ts; the period line and the gap are added here. */
export function factsOf(r: MonthlyReport): string {
  const p = r.month_perf;
  return [
    `Portefeuille : ${r.portfolioName} ; mois : ${r.month} ; valeur au ${r.date} : ${r.total.toFixed(2)} € dont trésorerie ${r.cash.toFixed(2)} €.`,
    `Lignes : ${r.lines.map((l) => `${l.name} ${l.value.toFixed(2)} € (${pct(l.weight)})`).join(" ; ")}.`,
    `Répartition : ${r.byClass.map((c) => `${c.label} ${pct(c.weight)}`).join(" ; ")}.`,
    p ? `Période mesurée : du ${p.from} au ${p.to} (${p.days} jours cotés).` : "",
    p ? `Rendement du mois (TWR) : ${pct(p.twr)} ; indice de référence (${BENCHMARK.name}) : ${pct(r.benchmark_twr)} ; ` +
        `écart à l'indice : ${r.gap_vs_benchmark ? `${r.gap_vs_benchmark.mul(100).toFixed(2)} points` : "non disponible"} ; ` +
        `cumul depuis le ${r.since_from ?? "non disponible"} : ${pct(r.since_twr)} ; max drawdown : ${pct(p.maxDrawdown)} ; volatilité annualisée : ${p.shortPeriod ? SHORT : pct(p.volatility)}.`
      : "Performance du mois non disponible (moins de deux jours cotés).",
  ].filter(Boolean).join("\n");
}

const SYSTEM = `Tu rédiges le commentaire du rapport mensuel d'un portefeuille, en français, pour son propriétaire.
Utilise uniquement les chiffres fournis, recopiés tels quels (même arrondi, même nombre de décimales) ; n'en calcule aucun autre.
Ton neutre et factuel ; aucun conseil d'investissement (pas d'« achetez », « vendez », « vous devriez »).
Réponds par un seul objet JSON conforme à ce JSON Schema, sans texte autour.
${JSON.stringify(z.toJSONSchema(ReportCommentary))}`;

/** Why a reply is refused: empty list = accepted. Schema first, then the two checks of the code. */
function judge(raw: string, facts: string): { commentary?: ReportCommentary; problems: string[] } {
  let json: unknown;
  try {
    json = extractJson(raw);
  } catch {
    return { problems: ["JSON illisible"] };
  }
  const parsed = ReportCommentary.safeParse(json);
  if (!parsed.success) return { problems: parsed.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`) };
  const text = [parsed.data.synthese, ...parsed.data.points_cles, ...parsed.data.risques].join("\n");
  const problems: string[] = [];
  const unknown = findUnsupportedNumbers(text, facts);
  if (unknown.length) problems.push(`nombres absents des chiffres calculés : ${unknown.join(", ")}`);
  const advice = findAdvice(text);
  if (advice.length) problems.push(`formulations de conseil : ${advice.join(", ")}`);
  return problems.length ? { problems } : { commentary: parsed.data, problems };
}

/** Asks the model for the commentary, checks it, and asks again with the reasons if it is refused.
 *  Throws after maxAttempts: the report is then published without commentary, never with a doubtful one. */
export async function commentate(
  report: MonthlyReport,
  engine: Engine,
  maxAttempts = 3,
  log: (message: string) => void = () => {},
): Promise<ReportCommentary> {
  const facts = factsOf(report);
  const messages: Message[] = [{ role: "user", content: `Faits du mois :\n${facts}` }];
  for (let attempt = 1; ; attempt++) {
    const raw = await engine(SYSTEM, messages);
    const { commentary, problems } = judge(raw, facts);
    if (commentary) return commentary;
    log(`essai ${attempt} refusé : ${problems.join(" ; ")}`);
    if (attempt >= maxAttempts) throw new Error(`commentaire impossible : ${problems.join(" ; ")}`);
    messages.push(
      { role: "assistant", content: raw },
      { role: "user", content: `Commentaire refusé (${problems.join(" ; ")}). Renvoie uniquement le JSON corrigé, en recopiant les chiffres fournis tels quels.` },
    );
  }
}
