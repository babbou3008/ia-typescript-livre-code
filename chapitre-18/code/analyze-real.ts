// Reads the raw real-judge files (essai-reel-main-real-*.txt) and prints the comparison with the hand-written
// "ideal" scores. Usage: node analyze-real.ts file1 [file2 ...]
import { readFileSync } from "node:fs";
import { CASES } from "./cases.ts";
import { answerOf, scoresOf, type Scores, type Version } from "./candidates.ts";
import { GOLDEN } from "./golden.ts";
import { grade } from "./assertions.ts";
import { THRESHOLDS } from "./gate.ts";
import { fmt, mean, stdev } from "./stats.ts";

type Line = { key: string; scores?: Scores; error?: string };
const K = ["faithful", "relevant", "clear"] as const;
const lines: Line[] = process.argv.slice(2).flatMap((f) =>
  readFileSync(f, "utf8").split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l)));
const by = new Map<string, Scores[]>();
let errors = 0;
for (const l of lines) { if (l.scores) by.set(l.key, [...(by.get(l.key) ?? []), l.scores]); else errors++; }
console.log(`${lines.length} appels, ${errors} erreurs de format, ${by.size} réponses distinctes jugées`);

// 1. Agreement with the ideal scores (first judgement of each answer only).
const diffs: Record<string, number[]> = { faithful: [], relevant: [], clear: [] };
const gaps: string[] = [];
for (const [key, runs] of by) {
  const [id, v] = key.split("/");
  const ideal = key.startsWith("extra") ? GOLDEN.find((g, n) => `extra${n}/${g.id}` === key)!.human : scoresOf(v as Version, id);
  for (const k of K) {
    const d = runs[0][k] - ideal[k];
    diffs[k].push(d);
    if (Math.abs(d) >= 2) gaps.push(`${key} ${k} : juge ${runs[0][k]}, étiquette ${ideal[k]}`);
  }
}
console.log("\n1. Accord avec les étiquettes écrites à la main (première passe)");
for (const k of K) {
  const d = diffs[k];
  console.log(`  ${k.padEnd(9)} écart absolu moyen ${fmt(mean(d.map(Math.abs)))}, identique ${d.filter((x) => x === 0).length}/${d.length}, à un point près ${d.filter((x) => Math.abs(x) <= 1).length}/${d.length}, biais moyen ${fmt(mean(d))}`);
}
console.log("  écarts de 2 points ou plus :"); gaps.forEach((g) => console.log("   - " + g));

// 2. Code checks vs the judge: where do they disagree?
console.log("\n2. Code et juge (réponse passant le code mais fidélité <= 2, ou échouant au code avec fidélité >= 4)");
for (const c of CASES) for (const v of ["v1", "v2", "v3"] as Version[]) {
  const r = by.get(`${c.id}/${v}`); if (!r) continue;
  const g = grade(c, answerOf(v, c.id));
  if (g.pass && r[0].faithful <= 2) console.log(`  ${c.id}/${v}: code ok, juge fidélité ${r[0].faithful}`);
  if (!g.pass && r[0].faithful >= 4) console.log(`  ${c.id}/${v}: code ÉCHEC (${g.failures.join(" ; ")}), juge fidélité ${r[0].faithful}`);
}

// 3. Means per version.
console.log("\n3. Moyennes par version (première passe, 12 cas)");
const mv: Record<string, Scores> = {};
for (const v of ["v1", "v2", "v3"]) {
  const rows = CASES.map((c) => by.get(`${c.id}/${v}`)?.[0]).filter((x): x is Scores => !!x);
  mv[v] = { faithful: mean(rows.map((r) => r.faithful)), relevant: mean(rows.map((r) => r.relevant)), clear: mean(rows.map((r) => r.clear)) };
  console.log(`  ${v}: fidélité ${fmt(mv[v].faithful)}, pertinence ${fmt(mv[v].relevant)}, clarté ${fmt(mv[v].clear)} (${rows.length} cas)`);
}
console.log(`  planchers du chapitre : fidélité ${THRESHOLDS.minMean.faithful}, pertinence ${THRESHOLDS.minMean.relevant}, clarté ${THRESHOLDS.minMean.clear}`);

// 4. Instability: answers judged more than once.
console.log("\n4. Réponses jugées plusieurs fois");
for (const [key, runs] of by) if (runs.length > 1) {
  console.log(`  ${key.padEnd(16)} ${runs.length}x : ` + K.map((k) => `${k[0]}=${runs.map((r) => r[k]).join("/")}`).join("  "));
}
const moved = [...by.values()].filter((r) => r.length > 1);
if (moved.length) {
  const sd = moved.flatMap((r) => K.map((k) => stdev(r.map((x) => x[k]))));
  console.log(`  écart type moyen des notes d'une même réponse : ${fmt(mean(sd))} (sur ${sd.length} séries)`);
  console.log(`  notes identiques à chaque passage : ${moved.flatMap((r) => K.map((k) => new Set(r.map((x) => x[k])).size === 1)).filter(Boolean).length}/${sd.length}`);
}

// 5. The CI gate of section 18.8 fed with the real judge's first-pass notes, v1 being the baseline.
import { checkReport, toBaseline } from "./gate.ts";
import type { Report } from "./run.ts";
const reportOf = (v: Version): Report => {
  const results = CASES.map((c) => ({ id: c.id, kind: c.kind, answer: answerOf(v, c.id), code: grade(c, answerOf(v, c.id)), scores: by.get(`${c.id}/${v}`)![0] }));
  return { version: v, results, codePassRate: results.filter((r) => r.code.pass).length / results.length, means: mv[v] };
};
console.log("\n5. Seuil du chapitre (planchers et tolérance de la section 18.8) avec les notes du vrai juge, v1 en référence");
const base = toBaseline(reportOf("v1"));
for (const v of ["v2", "v3"] as Version[]) {
  const problems = checkReport(reportOf(v), base);
  console.log(`  ${v} : ${problems.length ? "REFUSÉE" : "acceptée"}`); problems.forEach((p) => console.log("    - " + p));
}
