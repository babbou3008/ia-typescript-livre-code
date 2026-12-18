import Decimal from "decimal.js";

// Not in PortfolioLab: the real project asks the model for a structured output and leaves the figures to the
// user's review. This file is the control of the chapter: every number written by the model must be one of
// the numbers the code gave it, AND must have the same kind (a percentage, an amount in euros, a number of
// days, a date). Chapters 25 and 26 reuse this very file.

export type Kind = "pct" | "eur" | "days" | "date" | "year" | "plain";
/** A number with what it measures. `value` is canonical ("2,50" and "2.5" give "2.5"; a date gives "11-16"). */
export type Quantity = { kind: Kind; value: string; raw: string };

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MONTH = MONTHS.join("|");
// 2026, 10747.00, 10 747,00 (plain, thin or no-break space as thousands separator), 2,51.
const NUMBER = String.raw`\d+(?:[   ]\d{3})*(?:[.,]\d+)?`;

// One pattern, alternatives tried in this order at each position: ISO date, a month "2026-11", "16 au 20 novembre", "16 novembre 2026",
// "20/11/2026", then a number followed (or not) by its unit. A number glued to a letter ("T4", "S2") is a label, not a quantity.
const TOKEN = new RegExp(
  [
    String.raw`(?<iso>\d{4}-\d{2}-\d{2})`,
    String.raw`(?<ym>\d{4}-\d{2})(?!\d)`,
    String.raw`(?<d1>\d{1,2})(?:er)?\s+au\s+(?<d2>\d{1,2})(?:er)?\s+(?<m2>${MONTH})(?:\s+(?<y2>\d{4}))?`,
    String.raw`(?<d3>\d{1,2})(?:er)?\s+(?<m3>${MONTH})(?:\s+(?<y3>\d{4}))?`,
    String.raw`(?<d4>\d{1,2})/(?<m4>\d{1,2})(?:/(?<y4>\d{4}))?`,
    String.raw`(?<![\p{L}\d])(?<num>${NUMBER})(?:\s*(?<unit>%|pour cent|(?:points?|euros?|jours?)(?!\p{L})(?!\s+cl[ée]s)|€))?`,
  ].join("|"),
  "giu",
);

const canon = (token: string) => new Decimal(token.replace(/[   ]/g, "").replace(",", ".")).toString();
const two = (n: string | number) => String(n).padStart(2, "0");
const monthNumber = (name: string) => two(MONTHS.indexOf(name.toLowerCase()) + 1);

/** The numbers of a text, each with its kind. The kind comes from what is written next to the number:
 *  "%", "pour cent" or "points" = pct; "€" or "euros" = eur; "jours" = days; a date (ISO, "16 novembre",
 *  "20/11/2026") = date, and its year = year; anything else = plain. The sign is ignored on purpose:
 *  "a drop of 2.35 %" quotes the figure -2.35 %. */
export function quantitiesOf(text: string): Quantity[] {
  const out: Quantity[] = [];
  for (const m of text.matchAll(TOKEN)) {
    const g = m.groups!;
    const raw = m[0].trim();
    const date = (day: string, month: string, year?: string) => {
      out.push({ kind: "date", value: `${month}-${two(day)}`, raw });
      if (year) out.push({ kind: "year", value: year, raw });
    };
    if (g.ym) out.push({ kind: "year", value: g.ym.slice(0, 4), raw });
    else if (g.iso) date(g.iso.slice(8), g.iso.slice(5, 7), g.iso.slice(0, 4));
    else if (g.d1) {
      date(g.d1, monthNumber(g.m2), g.y2);
      date(g.d2, monthNumber(g.m2));
    } else if (g.d3) date(g.d3, monthNumber(g.m3), g.y3);
    else if (g.d4) date(g.d4, two(g.m4), g.y4);
    else {
      const unit = g.unit?.toLowerCase();
      let kind: Kind = "plain";
      if (unit === "%" || unit === "pour cent" || unit?.startsWith("point")) kind = "pct";
      else if (unit === "€" || unit?.startsWith("euro")) kind = "eur";
      else if (unit?.startsWith("jour")) kind = "days";
      else if (/^(19|20)\d{2}$/.test(g.num)) kind = "year";
      out.push({ kind, value: canon(g.num), raw });
    }
  }
  return out;
}

/** The quantities of a tool result written as JSON, where the unit is not next to the number but in the
 *  name of the key: `*_eur` (and `price`) = euros, `*_pct` = percentage, `twr`, `*_twr`, `max_drawdown`,
 *  `weight` = fraction (0.0251 is 2.51 %), `days` = days, `quantity` = plain; an ISO date is a date. Any other
 *  key (identifiers, labels, names) contributes nothing: digits glued to an identifier are not numbers. */
export function jsonQuantities(json: string): Quantity[] {
  const out: Quantity[] = [];
  const visit = (key: string, value: unknown) => {
    if (Array.isArray(value)) return value.forEach((v) => visit(key, v));
    if (value && typeof value === "object") return Object.entries(value).forEach(([k, v]) => visit(k, v));
    if (typeof value !== "string" && typeof value !== "number") return;
    const text = String(value);
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(text)) return void out.push(...quantitiesOf(text));
    if (!/^-?\d+(\.\d+)?$/.test(text)) return;
    const k = key.toLowerCase();
    const n = new Decimal(text);
    if (/_eur$/.test(k) || k === "price") out.push({ kind: "eur", value: n.abs().toString(), raw: text });
    else if (/_pct$/.test(k)) out.push({ kind: "pct", value: n.abs().toString(), raw: text });
    else if (/(^|_)(twr|drawdown|weight)$/.test(k)) out.push({ kind: "pct", value: n.mul(100).abs().toString(), raw: text });
    else if (k === "days") out.push({ kind: "days", value: n.toString(), raw: text });
    else if (k === "quantity") out.push({ kind: "plain", value: n.toString(), raw: text });
  };
  visit("", JSON.parse(json));
  return out;
}

/** Numbers written in `text` that the facts do not contain WITH THE SAME KIND. `facts` is a text (its numbers are
 *  read like those of `text`) or a list of quantities already typed. Empty list = every number comes from the code.
 *  With `rounding`, a written number also matches a fact rounded to the number of decimals it shows
 *  (chapter 26: the user chose the number of decimals). */
export function findUnsupportedNumbers(text: string, facts: string | Quantity[], { rounding = false } = {}): string[] {
  const allowed = typeof facts === "string" ? quantitiesOf(facts) : facts;
  const roundable = (k: Kind) => k === "pct" || k === "eur" || k === "plain"; // a date or a duration is never rounded
  const supported = (w: Quantity) =>
    allowed.some((a) => a.kind === w.kind && (a.value === w.value || (rounding && roundable(w.kind) && new Decimal(a.value).toDecimalPlaces(new Decimal(w.value).decimalPlaces()).eq(w.value))));
  return [...new Set(quantitiesOf(text).filter((w) => !supported(w)).map((w) => w.raw))];
}

// Phrases that turn a description into a recommendation. A net, not a guarantee: the list is short on purpose.
const ADVICE = /(?<!\p{L})(achetez|vendez|renforcez|allégez|vous devriez|je recommande|nous recommandons)(?!\p{L})/giu;

export function findAdvice(text: string): string[] {
  return [...new Set((text.match(ADVICE) ?? []).map((s) => s.toLowerCase()))];
}
