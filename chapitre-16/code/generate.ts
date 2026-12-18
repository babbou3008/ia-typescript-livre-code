import { z } from "zod";
import { extractJson, type Engine, type Message } from "./engine.ts";

// Why a reply was refused. Each kind has its own remedy and its own counter.
export type FailureKind = "truncated" | "unreadable" | "schema" | "ungrounded";

export type Outcome<T> =
  | { ok: true; value: T; attempts: number }
  | { ok: false; reason: string; attempts: number };

// A reply cut by the token limit leaves braces open (outside of strings).
export function looksTruncated(raw: string): boolean {
  let depth = 0;
  let inString = false;
  for (let i = raw.indexOf("{"); i >= 0 && i < raw.length; i++) {
    const c = raw[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
  }
  return raw.includes("{") && (depth > 0 || inString);
}

// Numbers as written in French text: 9 747,00 or 2.6 or 2026. Sign and unit are ignored.
const NUMBER = /(?<!\d)\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?(?!\d)|\d+(?:[.,]\d+)?/g;
export const numbersIn = (text: string): number[] =>
  (text.match(NUMBER) ?? []).map((n) => Number(n.replace(/[ \u00a0\u202f]/g, "").replace(",", ".")));

// Dates are removed first: "16/11/2026" in the source would otherwise make 16, 11 and 2026 "known numbers",
// and an invented "11 %" or "20 %" would pass. The price: a date written in the answer is not checked.
const MONTHS = "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre";
// Only REAL dates are removed (day 1-31, month 1-12): "49/50" or "12/99" is not a date, so its numbers stay checked.
// A fraction that looks like a date ("3/4" reads as 3 April) is still removed: a known limit.
const DAY = String.raw`(?:0?[1-9]|[12]\d|3[01])`;
const MONTH_NUM = String.raw`(?:1[0-2]|0?[1-9])`;
const DATE = new RegExp(
  String.raw`(?<!\d)\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?!\d)|(?<!\d)${DAY}(?:er)?\s+au\s+${DAY}/${MONTH_NUM}(?:/\d{4})?(?!\d)|(?<!\d)${DAY}/${MONTH_NUM}(?:/\d{4})?(?!\d)|(?<!\d)${DAY}(?:er)?(?:\s+au\s+${DAY}(?:er)?)?\s+(?:${MONTHS})(?:\s+\d{4})?|(?:${MONTHS})\s+\d{4}`,
  "giu",
);
export const withoutDates = (text: string) => text.replace(DATE, " ");

// Every number of the answer must exist in the source (dates apart): otherwise it was invented.
export function ungroundedNumbers(answer: string, source: string): number[] {
  const known = new Set(numbersIn(withoutDates(source)));
  return numbersIn(withoutDates(answer)).filter((n) => !known.has(n));
}

export type GenerateOptions<T> = {
  engine: Engine;
  system: string;
  input: string;
  schema: z.ZodType<T>;
  check?: (value: T) => string[];                              // semantic checks: problems found
  maxAttempts?: number;
  onFailure?: (kind: FailureKind, detail: string, attempt: number) => void;
};

const REMEDY: Record<FailureKind, string> = {
  truncated: "Ta réponse a été coupée avant la fin. Sois plus bref (deux phrases au plus) et renvoie le JSON complet.",
  unreadable: "Ta réponse n'est pas du JSON. Renvoie uniquement l'objet JSON.",
  schema: "Ta réponse n'a pas la forme demandée. Renvoie uniquement le JSON corrigé.",
  ungrounded: "Ta réponse contient des chiffres absents des données. N'utilise que les chiffres fournis.",
};

// Asks, checks, and asks again with the reason. Never throws on a bad reply: it returns an Outcome.
export async function generate<T>(o: GenerateOptions<T>): Promise<Outcome<T>> {
  const { engine, system, input, schema, check, maxAttempts = 3, onFailure } = o;
  const messages: Message[] = [{ role: "user", content: input }];
  let reason = "";
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const raw = await engine(system, messages);       // a service error is not handled here: see withRetry
    let kind: FailureKind;
    let detail: string;
    try {
      const parsed = schema.safeParse(extractJson(raw));
      if (parsed.success) {
        const problems = check?.(parsed.data) ?? [];
        if (problems.length === 0) return { ok: true, value: parsed.data, attempts: attempt };
        kind = "ungrounded";
        detail = problems.join(" ; ");
      } else {
        kind = "schema";
        detail = parsed.error.issues.map((i) => `${i.path.join(".") || "réponse"} : ${i.message}`).join(" ; ");
      }
    } catch {
      kind = looksTruncated(raw) ? "truncated" : "unreadable";
      detail = kind === "truncated" ? "JSON coupé" : "pas de JSON";
    }
    reason = `${kind} (${detail})`;
    onFailure?.(kind, detail, attempt);
    messages.push({ role: "assistant", content: raw }, { role: "user", content: `${REMEDY[kind]} Détail : ${detail}.` });
  }
  return { ok: false, reason, attempts: maxAttempts };
}
