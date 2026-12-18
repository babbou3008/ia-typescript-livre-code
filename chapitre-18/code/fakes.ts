import type { Engine } from "./engine.ts";
import { PROMPTS, answerOf, type Scores, type Version } from "./candidates.ts";
import { CASES } from "./cases.ts";
import { PADDING } from "./bias.ts";

// The model under test, simulated: it recognises which instruction it received and which question was asked,
// and returns the answer that was written by hand for that pair.
export const fakeModel: Engine = async (system, messages) => {
  const version = (Object.keys(PROMPTS) as Version[]).find((v) => PROMPTS[v] === system);
  const last = messages.at(-1)!.content;
  const c = CASES.find((k) => last.includes(k.question));
  if (!version || !c) throw new Error("simulation : instruction ou question inconnue");
  return answerOf(version, c.id);
};

// Small seeded random generator: same seed, same sequence.
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export type Behavior = {
  lengthBias?: boolean;      // rewards long answers, punishes very short ones
  noise?: number;            // chance, per criterion, of being off by one point
  seed?: number;
  approvesAll?: boolean;     // gives 5 to everything: the lenient judge
  invalidEvery?: number;     // answers outside the format one call in N
  positionMargin?: number;   // in a comparison, prefers the first answer unless the second wins by more than this margin
};

const clamp = (n: number) => Math.max(1, Math.min(5, n));
const total = (s: Scores) => s.faithful + s.relevant + s.clear;

// A SIMULATED judge: it looks up the scores that an ideal judge would give (written by hand), then applies a known flaw.
// It measures nothing about any real model; it exists to exercise the machinery and the tests for bias.
export function fakeJudge(truth: Map<string, Scores>, b: Behavior = {}): Engine {
  const random = rng(b.seed ?? 1);
  let calls = 0;
  const lookup = (answer: string): Scores => {
    const known = truth.get(answer.endsWith(PADDING) ? answer.slice(0, -PADDING.length) : answer);
    if (!known) throw new Error(`simulation : réponse inconnue « ${answer.slice(0, 40)} »`);
    return { ...known };
  };
  return async (_system, messages) => {
    calls++;
    const prompt = messages.at(-1)!.content;
    const pick = (tag: string) => prompt.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? "";
    if (prompt.includes("<a>")) {
      const [a, bAnswer] = [lookup(pick("a")), lookup(pick("b"))];
      const margin = b.positionMargin ?? 0;
      const diff = total(a) - total(bAnswer);
      const winner = diff === 0 ? "tie" : Math.abs(diff) <= margin ? "A" : diff > 0 ? "A" : "B";
      return JSON.stringify({ winner, reason: "(simulé)" });
    }
    if (b.invalidEvery && calls % b.invalidEvery === 0) return "Voici mon avis : plutôt une bonne réponse.";
    const answer = pick("reponse");
    let s = b.approvesAll ? { faithful: 5, relevant: 5, clear: 5 } : lookup(answer);
    if (b.lengthBias && !b.approvesAll) {
      const shift = answer.length >= 100 ? 1 : answer.length < 20 ? -1 : 0;
      s = { ...s, relevant: clamp(s.relevant + shift), clear: clamp(s.clear + shift) };
    }
    if (b.noise && !b.approvesAll) {
      for (const k of ["faithful", "relevant", "clear"] as const) if (random() < b.noise) s[k] = clamp(s[k] + (random() < 0.5 ? -1 : 1));
    }
    return JSON.stringify({ scores: s, reason: "(simulé)" });
  };
}
