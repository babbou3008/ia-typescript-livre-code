import type { Engine } from "./engine.ts";
import { SOURCE } from "./cases.ts";
import { CRITERIA, judge } from "./judge.ts";
import type { Labelled } from "./golden.ts";
import { mean } from "./stats.ts";

// Compares the judge with the labels of a human on a small set.
//  mae         : mean absolute error, over all criteria (in points)
//  within1     : share of notes within one point of the human's
//  separation  : mean "faithful" given to the answers a human found good (>= 4) minus those found bad (<= 2).
//                A judge that approves everything has a separation of zero.
export async function calibrate(engine: Engine, set: Labelled[]) {
  const errors: number[] = [];
  const good: number[] = [];
  const bad: number[] = [];
  for (const item of set) {
    const v = await judge(engine, SOURCE, item.question, item.answer);
    for (const k of CRITERIA) errors.push(Math.abs(v.scores[k] - item.human[k]));
    if (item.human.faithful >= 4) good.push(v.scores.faithful);
    if (item.human.faithful <= 2) bad.push(v.scores.faithful);
  }
  return { mae: mean(errors), within1: errors.filter((e) => e <= 1).length / errors.length, separation: mean(good) - mean(bad) };
}
