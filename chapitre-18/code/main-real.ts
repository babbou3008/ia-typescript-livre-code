// Real judge (ENGINE=subscription): judges hand-written answers and prints one JSON line per call, unretouched.
// usage: ENGINE=subscription node main-real.ts all          (every distinct answer once)
//        ENGINE=subscription node main-real.ts repeat id/v ... (the given answers again)
import { CASES, SOURCE } from "./cases.ts";
import { answerOf, scoresOf, type Version } from "./candidates.ts";
import { chooseEngine } from "./engine.ts";
import { GOLDEN } from "./golden.ts";
import { judge } from "./judge.ts";

type Item = { key: string; question: string; answer: string };
const items: Item[] = [];
for (const c of CASES) for (const v of ["v1", "v2", "v3"] as Version[]) items.push({ key: `${c.id}/${v}`, question: c.question, answer: answerOf(v, c.id) });
const known = new Set(items.map((i) => i.answer));
GOLDEN.forEach((g, n) => { if (!known.has(g.answer)) items.push({ key: `extra${n}/${g.id}`, question: g.question, answer: g.answer }); });

const [mode, ...keys] = process.argv.slice(2);
const todo = mode === "repeat" ? items.filter((i) => keys.includes(i.key)) : items;
const engine = chooseEngine();
for (const it of todo) {
  const t0 = Date.now();
  try {
    const v = await judge(engine, SOURCE, it.question, it.answer);
    console.log(JSON.stringify({ key: it.key, scores: v.scores, reason: v.reason, ms: Date.now() - t0 }));
  } catch (e) {
    console.log(JSON.stringify({ key: it.key, error: String(e).slice(0, 150), ms: Date.now() - t0 }));
  }
}
