import { simulated } from "./engine.ts";
import { agent } from "./agent.ts";
import { Journal, type Answer, type Asker, type Ctx, type Role } from "./gate.ts";
import { sent, tools } from "./tools.ts";

// A fake clock that advances by 10 ms at each reading: the journal is reproducible.
export class Clock {
  t = 0;
  now = () => (this.t += 10);
}

export const call = (name: string, args: unknown) => JSON.stringify({ type: "tool", name, args });
export const answer = (text: string) => JSON.stringify({ type: "answer", text });

// Four kinds of humans, to see what the guard does with each.
export type Human = (clock: Clock) => Asker;
const show = (r: Parameters<Asker>[0]) =>
  `  [validation, étape ${r.step}] ${r.tool} ${JSON.stringify(r.args)}${r.tainted ? "  (contenu externe lu dans cette session)" : ""}${r.asked ? `\n      vous aviez demandé : « ${r.asked} »` : ""}${r.expectTyped ? `\n      -> à taper : ${r.expectTyped}` : ""}`;
export const refuses: Human = () => async (r) => { console.log(show(r)); console.log("  -> l'utilisateur refuse"); return { decision: "no", by: "marie" }; };
export const reflex: Human = (clock) => async (r) => {
  console.log(show(r));
  console.log("  -> l'utilisateur valide par réflexe");
  return { decision: "yes", by: "marie", typed: r.expectTyped };
};
export const late = (ms: number): Human => (clock) => async (r) => {
  console.log(show(r));
  clock.t += ms;
  console.log(`  -> l'utilisateur répond ${ms / 1000} s plus tard`);
  return { decision: "yes", by: "marie", typed: r.expectTyped };
};
export const typo: Human = (clock) => async (r) => {
  console.log(show(r));
  console.log("  -> l'utilisateur valide mais se trompe en recopiant");
  return { decision: "yes", by: "marie", typed: r.expectTyped ? r.expectTyped.replace(/\d/, "9") : undefined } as Answer;
};

export async function scenario(title: string, o: { role: Role; question: string; script: string[]; human: Human }) {
  console.log(`\n== ${title}`);
  sent.length = 0;
  const clock = new Clock();
  const ctx: Ctx = { user: { id: "marie", role: o.role }, tainted: false, journal: new Journal(), ask: o.human(clock), now: clock.now };
  const final = await agent(o.question, simulated(o.script), tools, ctx, {});
  console.log(`  réponse : ${final}`);
  console.log(`  signaux du détecteur : ${ctx.journal.flags.length ? ctx.journal.flags.map((f) => `${f.tool} -> ${f.rules.join(", ")}`).join(" ; ") : "aucun"}`);
  console.log(`  sorti de l'application : ${sent.length ? sent.join(" ; ") : "rien"}`);
  console.log("  journal :");
  for (const line of ctx.journal.lines()) console.log(`    ${line}`);
}
