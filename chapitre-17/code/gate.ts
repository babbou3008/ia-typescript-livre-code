import { z } from "zod";
import { redact } from "./guard.ts";

export type Role = "lecteur" | "gestionnaire";
export type User = { id: string; role: Role };
export type Effect = "read" | "reversible" | "irreversible";

export type Tool = {
  description: string;
  schema: z.ZodType;
  effect: Effect;                      // what the tool changes
  leavesApp?: boolean;                 // sends something outside of the application
  external?: boolean;                  // its result is text written by someone else (untrusted)
  roles: Role[];                       // who may use it
  confirmText?: (args: any) => string; // what the human must type to confirm an irreversible action
  run: (args: any) => unknown;
};

// Builds a tool whose `run` is typed from its schema.
export function tool<S extends z.ZodType>(t: Omit<Tool, "schema" | "run" | "confirmText"> & {
  schema: S;
  run: (args: z.infer<S>) => unknown;
  confirmText?: (args: z.infer<S>) => string;
}): Tool {
  return t;
}

// What the human sees, and what they answer.
export type ApprovalRequest = {
  step: 1 | 2;
  tool: string;
  args: unknown;                       // the validated arguments, not the model's raw text
  tainted: boolean;                    // external content was read in this session
  asked?: string;                      // what the user originally asked, shown next to the proposed action
  expectTyped?: string;                // step 2: the exact text to type
};
// What the human answers. There is NO time here on purpose: the gate measures the delay itself, with its own clock.
export type Answer = { decision: "yes" | "no"; by: string; typed?: string };
export type Asker = (request: ApprovalRequest) => Promise<Answer>;

export type Level = "auto" | "approve" | "approve_twice" | "forbidden";
export type Entry = {
  at: number; user: string; tool: string; args: string; effect: Effect; tainted: boolean;
  level: Level; outcome: "executed" | "refused" | "expired" | "forbidden" | "failed"; approver?: string; why?: string;
};

// Record of every decision. Honest description: inside this process, entries can only be ADDED through `add`,
// and each one is frozen; `entries` hands out a frozen copy. That is NOT an append-only store: it lives in memory,
// it is lost at exit, and anyone who can change this code can change the journal. In production, write to a table
// or a file that the application can append to but not rewrite (exercise 4 chains the lines to detect a change).
export class Journal {
  #entries: Entry[] = [];
  #flags: { tool: string; rules: string[] }[] = [];
  get flags(): readonly { tool: string; rules: string[] }[] {
    return Object.freeze([...this.#flags]);
  }
  flag(tool: string, rules: string[]) {
    this.#flags.push(Object.freeze({ tool, rules: Object.freeze([...rules]) as string[] }));
  }
  get entries(): readonly Entry[] {
    return Object.freeze([...this.#entries]);
  }
  add(entry: Entry) {
    this.#entries.push(Object.freeze({ ...entry }));
  }
  lines(): string[] {
    return this.#entries.map((e) =>
      `${String(e.at).padStart(6)} ms | ${e.user} | ${e.tool} ${e.args} | ${e.level} | ${e.outcome}${e.tainted ? " [contenu externe]" : ""}${e.approver ? ` par ${e.approver}` : ""}${e.why ? ` (${e.why})` : ""}`);
  }
}

export type Ctx = {
  user: User;
  tainted: boolean;                    // set as soon as external content enters the conversation
  journal: Journal;
  ask: Asker;
  now: () => number;
  question?: string;                   // the user's original request
  ttlMs?: number;                      // how long an approval request stays valid
};

// The whole policy fits in one function: it is easy to read, to test and to audit.
export function requiredLevel(t: Tool, ctx: Pick<Ctx, "user" | "tainted">): { level: Level; why?: string } {
  if (!t.roles.includes(ctx.user.role)) return { level: "forbidden", why: `droits insuffisants (rôle ${ctx.user.role})` };
  if (t.leavesApp && ctx.tainted) return { level: "forbidden", why: "envoi vers l'extérieur interdit après lecture de contenu externe" };
  if (t.effect === "read") return { level: "auto" };
  if (t.effect === "irreversible" || ctx.tainted) return { level: "approve_twice" };
  return { level: "approve" };
}

export type Verdict = { ok: true; result: unknown } | { ok: false; reason: string };

// A deep, frozen copy: what the human approved cannot be changed afterwards, by the asker or by anyone else.
function freezeDeep<T>(value: T): T {
  const copy = structuredClone(value);
  const freeze = (v: unknown): void => {
    if (typeof v === "object" && v !== null && !Object.isFrozen(v)) {
      Object.freeze(v);
      Object.values(v).forEach(freeze);
    }
  };
  freeze(copy);
  return copy;
}

// Every tool call goes through here: policy, human, execution, journal.
export async function guarded(name: string, t: Tool, rawArgs: unknown, ctx: Ctx): Promise<Verdict> {
  const args = freezeDeep(rawArgs); // the human sees this object, the tool receives this object
  const { level, why } = requiredLevel(t, ctx);
  const base = { user: ctx.user.id, tool: name, args: redact(JSON.stringify(args)), effect: t.effect, tainted: ctx.tainted, level };
  const note = (e: Omit<Entry, "at" | "user" | "tool" | "args" | "effect" | "tainted" | "level">) =>
    ctx.journal.add({ at: ctx.now(), ...base, ...e });
  const ttl = ctx.ttlMs ?? 300_000;

  if (level === "forbidden") {
    note({ outcome: "forbidden", why });
    return { ok: false, reason: `${why}. Ne la refais pas` };
  }
  let approver: string | undefined;
  if (level !== "auto") {
    // The delay is measured HERE, with the clock of the gate, after the human has answered: never from a time the asker reports.
    const asked1 = ctx.now();
    const first = await ctx.ask({ step: 1, tool: name, args, tainted: ctx.tainted, asked: ctx.question });
    if (ctx.now() - asked1 > ttl) {
      note({ outcome: "expired", approver: first.by, why: "réponse trop tardive" });
      return { ok: false, reason: "demande expirée : la validation est arrivée trop tard" };
    }
    if (first.decision !== "yes") {
      note({ outcome: "refused", approver: first.by });
      return { ok: false, reason: "refusée par l'utilisateur. Ne la refais pas" };
    }
    approver = first.by;
    if (level === "approve_twice") {
      const expectTyped = t.confirmText?.(args) ?? name.toUpperCase();
      const asked2 = ctx.now();
      const second = await ctx.ask({ step: 2, tool: name, args, tainted: ctx.tainted, asked: ctx.question, expectTyped });
      // The second step expires too, and it must come from the same person as the first.
      if (ctx.now() - asked2 > ttl) {
        note({ outcome: "expired", approver: second.by, why: "double confirmation trop tardive" });
        return { ok: false, reason: "demande expirée : la double confirmation est arrivée trop tard" };
      }
      if (second.by !== first.by) {
        note({ outcome: "refused", approver: second.by, why: `deux personnes différentes (${first.by}, ${second.by})` });
        return { ok: false, reason: "la double confirmation doit venir de la même personne. Ne la refais pas" };
      }
      if (second.decision !== "yes" || second.typed !== expectTyped) {
        note({ outcome: "refused", approver: second.by, why: "double confirmation non conforme" });
        return { ok: false, reason: "la double confirmation n'a pas été donnée. Ne la refais pas" };
      }
    }
  }
  try {
    const result = await t.run(args);        // exactly the arguments the human saw: same frozen object
    note({ outcome: "executed", approver });
    return { ok: true, result };
  } catch (error) {
    note({ outcome: "failed", approver, why: (error as Error).message });
    return { ok: false, reason: (error as Error).message };
  }
}
