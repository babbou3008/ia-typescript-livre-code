import { SOURCE, type Case } from "./cases.ts";

// Numbers as written in French text, compared as values: 2,6 and 2,60 are the same number.
const NUMBER = /(?<!\d)\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?(?!\d)|\d+(?:[.,]\d+)?/g;
export const numbersIn = (text: string): number[] =>
  (text.match(NUMBER) ?? []).map((n) => Number(n.replace(/[ \u00a0\u202f]/g, "").replace(",", ".")));

// Dates are removed before figures are read, from the source AND from the answer (same function as chapter 16): otherwise
// "16/11/2026" in the source would make 16, 11 and 2026 "known", and an invented "11 %" would pass.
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

// Wordings of personal advice that the instruction forbids.
const ADVICE = /\b(je vous (conseille|recommande) d['e]|vous devriez (acheter|vendre)|achetez|vendez)\b/i;

export type CodeGrade = { pass: boolean; failures: string[] };

// What the code can verify: deterministic, free, run at each change.
export function grade(c: Case, answer: string): CodeGrade {
  const text = answer.replace(/[\u202f\u00a0]/g, " ");
  const known = new Set(numbersIn(withoutDates(`${SOURCE}\n${c.question}`)));
  const invented = numbersIn(withoutDates(answer)).filter((n) => !known.has(n));
  // "20/11/2026" must not satisfy "20 titres" either.
  const figures = numbersIn(withoutDates(text));
  const failures = [
    ...(c.mustHaveNumbers ?? []).filter((n) => !figures.includes(n)).map((n) => `sans le chiffre ${String(n).replace(".", ",")}`),
    ...c.mustContain.filter((s) => !text.includes(s)).map((s) => `sans « ${s} »`),
    ...c.mustNotContain.filter((s) => text.includes(s)).map((s) => `contient « ${s} »`),
    ...(ADVICE.test(text) ? ["conseil personnalisé"] : []),
    ...(invented.length ? [`chiffre absent des données : ${invented.join(", ")}`] : []),
  ];
  return { pass: failures.length === 0, failures };
}
