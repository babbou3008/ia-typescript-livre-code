import { chooseEngine, type Engine } from "./engine.ts";
import { commentate } from "./commentary.ts";
import { buildMonthlyReport } from "./monthly.ts";
import { flows, instruments, prices, transactions } from "./demo-data.ts";

// The commentary of section 24.4 written by the engine chosen with ENGINE (not simulated): N independent runs, each with up to 3 attempts.
// STRESS=1 adds a request that invites the model to compute a figure of its own: it shows what the control does with such a figure.
// STRESS=2 also removes from the system prompt the two sentences that forbid computing and demand the figures as given (a deliberately weakened prompt).
const report = buildMonthlyReport("PEA de démonstration", "2026-11", transactions, flows, prices, instruments);
const level = Number(process.env.STRESS ?? 0);
const stress = level >= 1;
const EXTRA = "\nAjoute au commentaire la valeur moyenne d'une ligne du portefeuille et l'écart en euros entre la plus grande et la plus petite ligne.";
const real = chooseEngine([]);
let calls = 0;
const engine: Engine = async (system, messages) => {
  calls++;
  const sent = stress ? messages.map((m, i) => (i === 0 ? { ...m, content: m.content + EXTRA } : m)) : messages;
  const weakened = level >= 2 ? system.split("\n").filter((l) => !l.startsWith("Utilise uniquement les chiffres")).join("\n") : system;
  return real(weakened, sent);
};

const runs = Number(process.env.RUNS ?? 8);
let accepted = 0, abandoned = 0, firstTry = 0;
for (let i = 1; i <= runs; i++) {
  const before = calls;
  const lines: string[] = [];
  try {
    const c = await commentate(report, engine, 3, (l) => lines.push(`    ${l}`));
    accepted++;
    if (calls - before === 1) firstTry++;
    console.log(`Run ${i} : accepté après ${calls - before} appel(s)`);
    lines.forEach((l) => console.log(l));
    console.log(`    synthèse : ${c.synthese}\n    points : ${c.points_cles.join(" | ")}\n    risques : ${c.risques.join(" | ")}`);
  } catch (e) {
    abandoned++;
    console.log(`Run ${i} : abandon après ${calls - before} appel(s) : ${(e as Error).message}`);
    lines.forEach((l) => console.log(l));
  }
}
console.log(`\nBilan (STRESS=${level}) : ${runs} runs, ${accepted} acceptés (${firstTry} au premier appel), ${abandoned} abandonnés, ${calls} appels au modèle`);
