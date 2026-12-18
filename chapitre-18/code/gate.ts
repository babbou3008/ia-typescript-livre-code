import type { Scores } from "./candidates.ts";
import type { Report } from "./run.ts";
import { fmt } from "./stats.ts";

export type Baseline = { version: string; codePassRate: number; means: Scores; passedIds: string[] };

export type Thresholds = {
  minCodePassRate: number;   // absolute floor on the share of cases passing the code checks
  minMean: Scores;           // absolute floor on each criterion
  maxDrop: number;           // tolerated drop of a mean against the baseline (must exceed the noise of the judge)
  maxCodeDrop: number;       // tolerated drop of the code pass rate
};

export const THRESHOLDS: Thresholds = {
  minCodePassRate: 0.9,
  minMean: { faithful: 4.0, relevant: 4.0, clear: 3.5 },
  maxDrop: 0.3,
  maxCodeDrop: 0.05,
};

export const toBaseline = (r: Report): Baseline => ({
  version: r.version, codePassRate: r.codePassRate, means: r.means,
  passedIds: r.results.filter((x) => x.code.pass).map((x) => x.id),
});

// The problems found; an empty list means that the candidate may go through.
export function checkReport(report: Report, baseline: Baseline, t: Thresholds = THRESHOLDS): string[] {
  const problems: string[] = [];
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  if (report.codePassRate < t.minCodePassRate) problems.push(`contrôles du code : ${pct(report.codePassRate)} < plancher ${pct(t.minCodePassRate)}`);
  if (report.codePassRate < baseline.codePassRate - t.maxCodeDrop) problems.push(`contrôles du code en baisse : ${pct(baseline.codePassRate)} -> ${pct(report.codePassRate)}`);
  for (const r of report.results) {
    if (!r.code.pass && baseline.passedIds.includes(r.id)) problems.push(`régression sur le cas « ${r.id} » : ${r.code.failures.join(", ")}`);
  }
  for (const k of ["faithful", "relevant", "clear"] as const) {
    const m = report.means[k];
    if (m < t.minMean[k]) problems.push(`${k} : moyenne ${fmt(m)} < plancher ${fmt(t.minMean[k], 1)}`);
    if (m < baseline.means[k] - t.maxDrop) problems.push(`${k} : baisse de ${fmt(baseline.means[k])} à ${fmt(m)} (tolérance ${fmt(t.maxDrop, 1)})`);
  }
  return problems;
}
