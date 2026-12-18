import { CASES } from "./cases.ts";
import type { Version } from "./candidates.ts";
import { fakeJudge, fakeModel } from "./fakes.ts";
import { TRUTH } from "./golden.ts";
import { runEval } from "./run.ts";
import { fmt } from "./stats.ts";

// The judge is simulated and has no flaw here: this run only checks the machinery.
const judgeEngine = fakeJudge(TRUTH);
const reports = {
  v1: await runEval("v1", fakeModel, judgeEngine),
  v2: await runEval("v2", fakeModel, judgeEngine),
  v3: await runEval("v3", fakeModel, judgeEngine),
};

console.log("cas          type         |  v1 code  v1 fid/pert/clair |  v2 code  v2 fid/pert/clair");
for (const [i, c] of CASES.entries()) {
  const cell = (v: Version) => {
    const r = reports[v].results[i];
    return `${r.code.pass ? "ok  " : "ÉCHEC"}  ${r.scores.faithful}/${r.scores.relevant}/${r.scores.clear}`;
  };
  console.log(`${c.id.padEnd(12)} ${c.kind.padEnd(12)} |  ${cell("v1").padEnd(17)}   |  ${cell("v2")}`);
}

console.log("\nversion | contrôles du code | fidélité | pertinence | clarté");
for (const v of ["v1", "v2", "v3"] as const) {
  const r = reports[v];
  console.log(`${v}      | ${String(Math.round(r.codePassRate * 100) + " %").padEnd(17)} | ${fmt(r.means.faithful).padEnd(8)} | ${fmt(r.means.relevant).padEnd(10)} | ${fmt(r.means.clear)}`);
}

console.log("\nÉchecs des contrôles du code :");
for (const v of ["v1", "v2", "v3"] as const) {
  for (const r of reports[v].results.filter((x) => !x.code.pass)) console.log(`  ${v} ${r.id} : ${r.code.failures.join(" ; ")}`);
}
