import { readFileSync } from "node:fs";
import { fakeJudge, fakeModel } from "./fakes.ts";
import { THRESHOLDS, checkReport, type Baseline } from "./gate.ts";
import { TRUTH } from "./golden.ts";
import { runEval } from "./run.ts";
import { fmt } from "./stats.ts";

const baseline: Baseline = JSON.parse(readFileSync(new URL("./baseline.json", import.meta.url), "utf8"));
console.log(`référence : ${baseline.version}, contrôles du code ${Math.round(baseline.codePassRate * 100)} %, fidélité ${fmt(baseline.means.faithful)}\n`);

let failed = false;
for (const candidate of ["v2", "v3"] as const) {
  const report = await runEval(candidate, fakeModel, fakeJudge(TRUTH));
  const problems = checkReport(report, baseline, THRESHOLDS);
  console.log(`candidat ${candidate} : contrôles du code ${Math.round(report.codePassRate * 100)} %, fidélité ${fmt(report.means.faithful)}, pertinence ${fmt(report.means.relevant)}, clarté ${fmt(report.means.clear)}`);
  if (problems.length === 0) console.log("  -> accepté\n");
  else {
    failed = true;
    console.log("  -> REFUSÉ");
    for (const p of problems) console.log(`     - ${p}`);
    console.log();
  }
}
process.exitCode = failed ? 1 : 0;   // a non-zero code stops the pipeline of the CI
