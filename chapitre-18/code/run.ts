import { CASES, SOURCE, type Case, type Kind } from "./cases.ts";
import { PROMPTS, type Scores, type Version } from "./candidates.ts";
import type { Engine } from "./engine.ts";
import { grade, type CodeGrade } from "./assertions.ts";
import { judge } from "./judge.ts";
import { mean } from "./stats.ts";

export type CaseResult = { id: string; kind: Kind; answer: string; code: CodeGrade; scores: Scores };
export type Report = { version: Version; results: CaseResult[]; codePassRate: number; means: Scores };

// Runs a version of the instruction over the whole set: answer, code checks, judge.
export async function runEval(version: Version, model: Engine, judgeEngine: Engine, cases: Case[] = CASES): Promise<Report> {
  const results: CaseResult[] = [];
  for (const c of cases) {
    const answer = await model(PROMPTS[version], [{ role: "user", content: `<donnees>\n${SOURCE}\n</donnees>\n${c.question}` }]);
    const verdict = await judge(judgeEngine, SOURCE, c.question, answer);
    results.push({ id: c.id, kind: c.kind, answer, code: grade(c, answer), scores: verdict.scores });
  }
  const avg = (k: keyof Scores) => mean(results.map((r) => r.scores[k]));
  return {
    version,
    results,
    codePassRate: results.filter((r) => r.code.pass).length / results.length,
    means: { faithful: avg("faithful"), relevant: avg("relevant"), clear: avg("clear") },
  };
}

// The same version judged several times: the means are averaged, which divides the noise of the judge (not its bias).
// Answers and code checks do not change from one repetition to the next (here the model is replayed identically).
export function averageReports(reports: Report[]): Report {
  const avg = (k: keyof Scores) => mean(reports.map((r) => r.means[k]));
  return { ...reports[0], means: { faithful: avg("faithful"), relevant: avg("relevant"), clear: avg("clear") } };
}
