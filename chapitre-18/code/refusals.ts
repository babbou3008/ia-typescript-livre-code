import { runEval, averageReports, type Report } from "./run.ts";
import { fakeJudge, fakeModel } from "./fakes.ts";
import { TRUTH } from "./golden.ts";
import { checkReport, toBaseline } from "./gate.ts";

// False refusals of the gate: the SAME instruction (v1) judged twice, once as the reference and once as the "candidate".
// Every refusal for a drop is a false alarm, since nothing changed. `repeats` = how many judgements are averaged on each side.
export async function falseRefusals(repeats: number, pairs = 30, noise = 0.3) {
  let refused = 0;
  for (let i = 0; i < pairs; i++) {
    const side = async (first: number) => {
      const reports: Report[] = [];
      for (let j = 0; j < repeats; j++) reports.push(await runEval("v1", fakeModel, fakeJudge(TRUTH, { noise, seed: first + j })));
      return averageReports(reports);
    };
    const reference = await side(1000 + i * 50);
    const candidate = await side(5000 + i * 50);
    if (checkReport(candidate, toBaseline(reference)).some((p) => p.includes("baisse"))) refused++;
  }
  return { refused, pairs, rate: refused / pairs };
}
