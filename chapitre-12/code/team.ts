import { z } from "zod";
import { extractJson, type Engine } from "./engine.ts";

// ---- Contracts: what a specialist may answer ----

export type Specialist = {
  description: string;
  engine: Engine;
  result: z.ZodType; // the shape of its result when the work is done
  inputs?: string[]; // the specialists whose results it receives (and nothing else)
  check?: (result: any, done: Record<string, any>) => string[]; // checks made by code, not by a model
};

// A specialist either does the work, or says what it is missing. Never free text.
const Reply = (result: z.ZodType) =>
  z.discriminatedUnion("status", [
    z.object({ status: z.literal("done"), result }),
    z.object({ status: z.literal("blocked"), needs: z.string(), reason: z.string() }),
  ]);

const Decision = z.object({ next: z.string(), task: z.string() });

export type Budget = { maxSteps: number; maxCalls: number; maxChars: number };
export const defaultBudget: Budget = { maxSteps: 8, maxCalls: 20, maxChars: 20_000 };

export type Stop = "finished" | "incomplete" | "max_steps" | "loop" | "budget";
// `summary` is what the supervisor sees of a result: a short cut of it, never the whole thing.
export type Entry = { agent: string; status: "done" | "blocked" | "rejected"; note: string; summary?: string };

export class TeamError extends Error {}
class BudgetExceeded extends Error {}
const SUMMARY_CHARS = 120;

// Counts the model calls and the characters sent (a rough stand-in for tokens), and refuses to go past the budget.
function meterFor(budget: Budget) {
  const usage = { calls: 0, chars: 0 };
  const call = async (engine: Engine, system: string, content: string) => {
    const chars = system.length + content.length;
    if (usage.calls + 1 > budget.maxCalls || usage.chars + chars > budget.maxChars) throw new BudgetExceeded("budget épuisé");
    usage.calls++;
    usage.chars += chars;
    return engine(system, [{ role: "user", content }]);
  };
  return { usage, call };
}

function describeError(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues.map((i) => `${i.path.join(".") || "réponse"} : ${i.message}`).join(" ; ");
  if (error instanceof SyntaxError) return "réponse illisible : un objet JSON est attendu";
  return error instanceof Error ? error.message : String(error);
}

type Call = ReturnType<typeof meterFor>["call"];

// One specialist works. The code gives it only the results it needs, and checks what it returns.
async function ask(name: string, sp: Specialist, task: string, done: Record<string, unknown>, call: Call): Promise<{ entry: Entry; result?: unknown }> {
  const missing = (sp.inputs ?? []).filter((n) => !(n in done));
  if (missing.length > 0) {
    // No model call: the dependency is checked by code.
    return { entry: { agent: name, status: "blocked", note: `il manque le résultat de : ${missing.join(", ")}` } };
  }
  const input = Object.fromEntries((sp.inputs ?? []).map((n) => [n, done[n]]));
  const system = `Tu es spécialiste : ${sp.description}
Réponds par UN objet JSON : {"status":"done","result":...} ou, s'il te manque quelque chose, {"status":"blocked","needs":"<spécialiste>","reason":"..."}.
Forme de "result" : ${JSON.stringify(z.toJSONSchema(sp.result))}`;
  let reply: z.infer<ReturnType<typeof Reply>>;
  try {
    reply = Reply(sp.result).parse(extractJson(await call(sp.engine, system, `Consigne : ${task}\nRésultats reçus : ${JSON.stringify(input)}`)));
  } catch (error) {
    if (error instanceof BudgetExceeded) throw error;
    throw new TeamError(`${name} : ${describeError(error)}`);
  }
  if (reply.status === "blocked") return { entry: { agent: name, status: "blocked", note: `a besoin de ${reply.needs} : ${reply.reason}` } };
  const problems = sp.check?.(reply.result, done) ?? [];
  if (problems.length > 0) return { entry: { agent: name, status: "rejected", note: `refusé par le code : ${problems.join(" ; ")}` } };
  const json = JSON.stringify(reply.result);
  const summary = json.length > SUMMARY_CHARS ? json.slice(0, SUMMARY_CHARS) + "…" : json;
  return { entry: { agent: name, status: "done", note: "terminé", summary }, result: reply.result };
}

// ---- The supervisor pattern ----

export type TeamOptions = { budget?: Budget; loopGuard?: boolean; log?: (line: string) => void };

export async function runTeam(goal: string, supervisor: Engine, team: Record<string, Specialist>, finalRole: string, options: TeamOptions = {}) {
  const { budget = defaultBudget, loopGuard = true, log = () => {} } = options;
  const { usage, call } = meterFor(budget);
  const notebook: Entry[] = [];
  const done: Record<string, unknown> = {};
  const seen = new Map<string, number>();
  const roster = Object.entries(team).map(([name, s]) => `- ${name} : ${s.description}`).join("\n");
  const system = `Tu diriges une équipe. Spécialistes :\n${roster}\nÀ chaque tour, réponds par UN JSON {"next":"<spécialiste>"|"FINISH","task":"consigne courte"}. Réponds FINISH quand le travail est fini.`;
  const outcome = (stopped: Stop) => ({ stopped, notebook, usage, answer: done[finalRole] });

  try {
    for (let step = 1; step <= budget.maxSteps; step++) {
      const state = `Objectif : ${goal}\nTravail déjà fait :\n${notebook.map((n) => `- [${n.agent}] ${n.note}${n.summary ? ` ; résultat : ${n.summary}` : ""}`).join("\n") || "(rien)"}`;
      let decision: z.infer<typeof Decision>;
      try {
        decision = Decision.parse(extractJson(await call(supervisor, system, state)));
      } catch (error) {
        if (error instanceof BudgetExceeded) throw error;
        throw new TeamError(`superviseur : ${describeError(error)}`);
      }
      if (decision.next === "FINISH") return outcome(finalRole in done ? "finished" : "incomplete");
      const sp = team[decision.next];
      if (!sp) throw new TeamError(`spécialiste inconnu : ${decision.next}`);
      const { entry, result } = await ask(decision.next, sp, decision.task, done, call);
      notebook.push(entry);
      if (entry.status === "done") done[entry.agent] = result;
      log(`tour ${step} : ${entry.agent} -> ${entry.status} (${entry.note})`);
      // No progress: the same specialist ends in the same state as before.
      const key = `${entry.agent}|${entry.status}|${entry.note}|${JSON.stringify(result ?? null)}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
      if (loopGuard && seen.get(key)! >= 2) return outcome("loop");
    }
    return outcome("max_steps");
  } catch (error) {
    if (error instanceof BudgetExceeded) return outcome("budget");
    throw error;
  }
}

// ---- The same specialists, in an order written by the developer (a workflow, chapter 10) ----

export async function runPipeline(goal: string, order: string[], team: Record<string, Specialist>, budget: Budget = defaultBudget) {
  const { usage, call } = meterFor(budget);
  const done: Record<string, unknown> = {};
  for (const name of order) {
    const { entry, result } = await ask(name, team[name], goal, done, call);
    if (entry.status !== "done") throw new TeamError(`${name} : ${entry.note}`);
    done[name] = result;
  }
  return { usage, done };
}
