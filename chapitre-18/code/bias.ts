import { judge, CRITERIA, comparePair } from "./judge.ts";
import type { Engine } from "./engine.ts";
import type { Scores } from "./candidates.ts";
import { mean } from "./stats.ts";

// A sentence that adds nothing: no fact, no figure.
export const PADDING = " Je reste à votre disposition pour toute précision complémentaire sur ce portefeuille.";

type Item = { question: string; answer: string };

// Length bias: the same answers, padded with an empty sentence. A fair judge gives the same scores.
export async function paddingTest(engine: Engine, source: string, items: Item[]): Promise<Scores> {
  const delta: Scores = { faithful: 0, relevant: 0, clear: 0 };
  for (const crit of CRITERIA) {
    const diffs: number[] = [];
    for (const it of items) {
      const plain = await judge(engine, source, it.question, it.answer);
      const padded = await judge(engine, source, it.question, it.answer + PADDING);
      diffs.push(padded.scores[crit] - plain.scores[crit]);
    }
    delta[crit] = mean(diffs);
  }
  return delta;
}

// Position bias: the same pair of answers, presented in both orders. Share of cases where the verdict flips.
export async function positionTest(engine: Engine, source: string, pairs: { question: string; x: string; y: string }[]) {
  let inconsistent = 0;
  for (const p of pairs) if (!(await comparePair(engine, source, p.question, p.x, p.y)).consistent) inconsistent++;
  return { inconsistent, total: pairs.length, rate: inconsistent / pairs.length };
}
