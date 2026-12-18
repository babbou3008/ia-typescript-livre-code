import { z } from "zod";
import { extractJson, type Engine } from "./engine.ts";
import type { PlanTool } from "./tools.ts";

// ---- The plan is data: a list of steps, validated by a schema ----

export const Plan = z.object({
  steps: z.array(z.object({
    tool: z.string(),
    args: z.record(z.string(), z.unknown()),
    saveAs: z.string().regex(/^[a-z][a-z0-9_]*$/, "nom en minuscules, ex. total"),
  })).min(1).max(8),
});
export type Plan = z.infer<typeof Plan>;

// A sensitive step that really ran. It lives as long as the whole request, across re-plans: its effect cannot be undone.
export type Executed = { tool: string; args: Record<string, unknown>; result: unknown };

export type Limits = { maxCost: number; allowSensitive: boolean; executed?: Executed[] };

// An argument written "$name" means: the result of the earlier step saved as "name".
const isRef = (value: unknown): value is string => typeof value === "string" && value.startsWith("$");

// ---- The plan is checked by code, before anything runs. Returns ALL the problems found. ----

export function checkPlan(plan: Plan, tools: Record<string, PlanTool>, limits: Limits): string[] {
  const problems: string[] = [];
  const defined = new Set<string>();
  let cost = 0;
  plan.steps.forEach((step, i) => {
    const where = `étape ${i + 1} (${step.tool})`;
    const t = tools[step.tool];
    if (!t) {
      problems.push(`${where} : outil inconnu`);
    } else {
      cost += t.cost;
      if (t.sensitive && !limits.allowSensitive) problems.push(`${where} : outil sensible, qui exige l'accord d'un humain`);
      if (t.sensitive) {
        // A sensitive step that already ran is never run again. With a reference in its arguments we cannot compare: refuse too.
        const sameTool = (limits.executed ?? []).filter((e) => e.tool === step.tool);
        const hasRef = Object.values(step.args).some(isRef);
        if (sameTool.some((e) => JSON.stringify(e.args) === JSON.stringify(step.args)) || (hasRef && sameTool.length > 0)) {
          problems.push(`${where} : déjà exécuté, un outil sensible n'est jamais rejoué (retirez cette étape)`);
        }
      }
      const expected = Object.keys(t.schema.shape);
      for (const key of expected) if (!(key in step.args)) problems.push(`${where} : argument manquant « ${key} »`);
      for (const [key, value] of Object.entries(step.args)) {
        if (!expected.includes(key)) problems.push(`${where} : argument inconnu « ${key} »`);
        else if (isRef(value)) {
          if (!defined.has(value.slice(1))) problems.push(`${where} : « ${value} » n'est pas encore défini`);
        } else {
          const check = t.schema.shape[key].safeParse(value);
          if (!check.success) problems.push(`${where} : ${key} : ${check.error.issues.map((x) => x.message).join(" ; ")}`);
        }
      }
    }
    if (defined.has(step.saveAs)) problems.push(`${where} : le nom « ${step.saveAs} » est déjà utilisé`);
    defined.add(step.saveAs);
  });
  if (cost > limits.maxCost) problems.push(`coût total ${cost} supérieur au maximum ${limits.maxCost}`);
  return problems;
}

export const totalCost = (plan: Plan, tools: Record<string, PlanTool>) =>
  plan.steps.reduce((sum, s) => sum + (tools[s.tool]?.cost ?? 0), 0);

// What a human reads before approving: one line per step.
export function describePlan(plan: Plan, tools: Record<string, PlanTool>): string {
  const lines = plan.steps.map((s, i) => `${i + 1}. ${s.tool}(${JSON.stringify(s.args)}) -> ${s.saveAs}${tools[s.tool]?.sensitive ? "   [SENSIBLE]" : ""}`);
  return [...lines, `coût : ${totalCost(plan, tools)}`].join("\n");
}

// ---- Execution: plain code, no model call ----

export async function execute(plan: Plan, tools: Record<string, PlanTool>, log: (line: string) => void = () => {}, executed: Executed[] = []) {
  const memory: Record<string, unknown> = {};
  for (const [i, step] of plan.steps.entries()) {
    const t = tools[step.tool];
    const raw = Object.fromEntries(Object.entries(step.args).map(([k, v]) => [k, isRef(v) ? memory[v.slice(1)] : v]));
    const args = t.schema.parse(raw); // checked again: a result may have the wrong shape
    if (t.sensitive && executed.some((e) => e.tool === step.tool && JSON.stringify(e.args) === JSON.stringify(args))) {
      throw new Error(`étape ${i + 1} (${step.tool}) déjà exécutée : un outil sensible n'est jamais rejoué`);
    }
    memory[step.saveAs] = await t.run(args);
    if (t.sensitive) executed.push({ tool: step.tool, args, result: memory[step.saveAs] }); // recorded right after the effect
    log(`  ${i + 1}. ${step.tool} ${JSON.stringify(args)} -> ${JSON.stringify(memory[step.saveAs])}`);
  }
  return memory;
}

// ---- Plan, check, approve, execute ----

export class PlanRejected extends Error {
  problems: string[];
  constructor(problems: string[]) {
    super(`plan rejeté : ${problems.join(" | ")}`);
    this.problems = problems;
  }
}
export class PlanDeclined extends Error {}

// What a human (or the planner) must know: the effects that already happened and cannot be undone.
export const describeExecuted = (executed: Executed[]) =>
  executed.map((e) => `- ${e.tool}(${JSON.stringify(e.args)}) -> ${JSON.stringify(e.result)}`).join("\n");

export type PlanOptions = {
  maxReplans?: number;
  maxCost?: number;
  approve?: (planText: string) => Promise<boolean>; // asked before a plan that contains a sensitive tool
  log?: (line: string) => void;
};

const plannerPrompt = (tools: Record<string, PlanTool>) => `Tu planifies. Réponds par UN objet JSON :
{"steps":[{"tool":"...","args":{...},"saveAs":"nom"}]}
Outils disponibles :
${Object.entries(tools).map(([name, t]) => `- ${name} : ${t.description}`).join("\n")}
Une étape peut utiliser le résultat d'une étape précédente avec "$nom". Huit étapes au plus.`;

export async function planAndExecute(goal: string, planner: Engine, tools: Record<string, PlanTool>, options: PlanOptions = {}) {
  const { maxReplans = 1, maxCost = 10, approve, log = () => {} } = options;
  const executed: Executed[] = []; // sensitive steps already run, kept across attempts
  const limits: Limits = { maxCost, allowSensitive: approve !== undefined, executed };
  let feedback = "";
  let lastProblems: string[] = [];
  for (let attempt = 0; attempt <= maxReplans; attempt++) {
    const raw = await planner(plannerPrompt(tools), [{ role: "user", content: goal + feedback }]);
    let plan: Plan;
    try {
      plan = Plan.parse(extractJson(raw));
    } catch (error) {
      lastProblems = [error instanceof z.ZodError ? error.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join(" ; ") : "réponse illisible"];
      log(`plan ${attempt + 1} : forme invalide, ${lastProblems[0]}`);
      feedback = `\nTon plan précédent est invalide : ${lastProblems[0]}. Propose un plan corrigé.`;
      continue;
    }
    lastProblems = checkPlan(plan, tools, limits);
    if (lastProblems.length > 0) {
      log(`plan ${attempt + 1} : rejeté avant exécution\n${lastProblems.map((p) => "  - " + p).join("\n")}`);
      feedback = `\nTon plan précédent est rejeté :\n${lastProblems.map((p) => "- " + p).join("\n")}\nPropose un plan corrigé.`;
      continue;
    }
    if (plan.steps.some((s) => tools[s.tool].sensitive)) {
      const already = executed.length > 0 ? `\nDÉJÀ PARTI (ne sera pas rejoué) :\n${describeExecuted(executed)}` : "";
      if (!(await approve!(describePlan(plan, tools) + already))) {
        throw new PlanDeclined(executed.length > 0
          ? `plan refusé par l'utilisateur ; mais des étapes sensibles sont déjà parties :\n${describeExecuted(executed)}`
          : "plan refusé par l'utilisateur : rien n'a été exécuté");
      }
    }
    log(`plan ${attempt + 1} : accepté (${plan.steps.length} étape${plan.steps.length > 1 ? "s" : ""}, coût ${totalCost(plan, tools)}), exécution`);
    try {
      return { plan, results: await execute(plan, tools, log, executed), replans: attempt };
    } catch (error) {
      const reason = error instanceof z.ZodError ? error.issues.map((i) => i.message).join(" ; ") : (error as Error).message;
      lastProblems = [reason];
      log(`plan ${attempt + 1} : échec à l'exécution, ${reason}`);
      const sent = executed.length > 0 ? `\nAttention, ces étapes sensibles ont DÉJÀ été exécutées et ne seront pas rejouées ; ne les remets pas dans le plan :\n${describeExecuted(executed)}` : "";
      feedback = `\nTon plan précédent a échoué à l'exécution : ${reason}.${sent}\nPropose un plan corrigé.`;
    }
  }
  if (executed.length > 0) lastProblems = [...lastProblems, `déjà parti, à vérifier à la main :\n${describeExecuted(executed)}`];
  throw new PlanRejected(lastProblems);
}
