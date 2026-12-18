import { CASES, SOURCE } from "./cases.ts";
import { answerOf } from "./candidates.ts";
import { paddingTest, positionTest } from "./bias.ts";
import { fakeJudge, fakeModel } from "./fakes.ts";
import { GOLDEN, TRUTH } from "./golden.ts";
import { calibrate } from "./calibrate.ts";
import { runEval } from "./run.ts";
import { falseRefusals } from "./refusals.ts";
import { fmt, mean, stdev } from "./stats.ts";

// 1. Noise: the same version, judged 20 times. The spread is the smallest difference you can trust.
const means: number[][] = [[], [], []];
for (let seed = 1; seed <= 20; seed++) {
  const r = await runEval("v1", fakeModel, fakeJudge(TRUTH, { noise: 0.3, seed }));
  [r.means.faithful, r.means.relevant, r.means.clear].forEach((m, i) => means[i].push(m));
}
console.log("1. Bruit du juge (v1 jugée 20 fois, juge qui décale 30 % de ses notes d'un point) :");
["fidélité", "pertinence", "clarté"].forEach((name, i) =>
  console.log(`   ${name.padEnd(10)} moyenne ${fmt(mean(means[i]))}, écart type ${fmt(stdev(means[i]))}, plage ${fmt(Math.min(...means[i]))} à ${fmt(Math.max(...means[i]))}`));

// 2. Length bias: padding changes nothing about the facts.
const items = CASES.map((c) => ({ question: c.question, answer: answerOf("v1", c.id) }));
const fair = await paddingTest(fakeJudge(TRUTH), SOURCE, items);
const biased = await paddingTest(fakeJudge(TRUTH, { lengthBias: true }), SOURCE, items);
console.log("\n2. Test de remplissage (ajout d'une phrase vide à chaque réponse de v1), variation moyenne des notes :");
console.log(`   juge sans biais       : fidélité ${fmt(fair.faithful)}, pertinence ${fmt(fair.relevant)}, clarté ${fmt(fair.clear)}`);
console.log(`   juge biaisé (longueur): fidélité ${fmt(biased.faithful)}, pertinence ${fmt(biased.relevant)}, clarté ${fmt(biased.clear)}`);

const gap = async (opts: Parameters<typeof fakeJudge>[1]) => {
  const j = fakeJudge(TRUTH, opts);
  const [a, b] = [await runEval("v1", fakeModel, j), await runEval("v2", fakeModel, j)];
  return b.means.clear - a.means.clear;
};
console.log(`   écart de clarté v2 - v1 : ${fmt(await gap({}))} (sans biais) contre ${fmt(await gap({ lengthBias: true }))} (juge biaisé)`);

// 3. Position bias: v1 against v2, in both orders.
const pairs = CASES.map((c) => ({ question: c.question, x: answerOf("v1", c.id), y: answerOf("v2", c.id) }));
console.log("\n3. Test de position (v1 contre v2, dans les deux ordres) :");
for (const [label, margin] of [["juge sans biais", 0], ["juge qui préfère la première réponse", 3]] as const) {
  const r = await positionTest(fakeJudge(TRUTH, { positionMargin: margin }), SOURCE, pairs);
  console.log(`   ${label.padEnd(38)}: verdict changé par l'ordre dans ${r.inconsistent} cas sur ${r.total}`);
}

// 4. Calibration against human labels.
console.log(`\n4. Calibration sur ${GOLDEN.length} réponses étiquetées par un humain :`);
for (const [label, opts] of [
  ["juge sans biais, un peu bruité", { noise: 0.25, seed: 3 }],
  ["juge qui approuve tout", { approvesAll: true }],
] as const) {
  const c = await calibrate(fakeJudge(TRUTH, opts), GOLDEN);
  console.log(`   ${label.padEnd(32)}: erreur moyenne ${fmt(c.mae)} point, ${Math.round(c.within1 * 100)} % à un point près, séparation bonnes/mauvaises (fidélité) ${fmt(c.separation)}`);
}

// 5. Invalid verdicts: one call out of five is not JSON; the judge asks again.
const flaky = await runEval("v1", fakeModel, fakeJudge(TRUTH, { invalidEvery: 5 }));
console.log(`\n5. Juge qui sort du format un appel sur cinq : ${flaky.results.length} cas notés quand même (un réessai à chaque fois).`);

// 6. What the noise does to the gate: the SAME instruction compared with itself (nothing changed, so every refusal is false).
console.log("\n6. Faux refus du seuil (v1 contre v1, juge bruité, 30 paires de jugements, tolérance de 0,3 point) :");
for (const repeats of [1, 3, 5]) {
  const r = await falseRefusals(repeats);
  console.log(`   chaque côté jugé ${repeats} fois, moyenne des jugements : ${r.refused} refus à tort sur ${r.pairs}`);
}
