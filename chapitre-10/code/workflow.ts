import Decimal from "decimal.js";
import { z } from "zod";
import { extractJson, type Engine } from "./engine.ts";

// ---- Typed data passed from one step to the next ----

const DecimalText = z.string().regex(/^\d+(\.\d+)?$/, 'nombre décimal avec un point, ex. "61.42"');

export const Trade = z.object({
  isin: z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}\d$/, "ISIN de 12 caractères attendu"),
  quantity: z.number().int().positive(),
  price: DecimalText,
});
export type Trade = z.infer<typeof Trade>;

export type Valuation = { isin: string; quantity: number; price: string; value: string };

// Everything the workflow knows so far. A step that is done leaves its result here.
export type State = { notice: string; trade?: Trade; valuation?: Valuation; comment?: string };

export type Engines = { extractor: Engine; writer: Engine };

// ---- Errors: they always say which step failed, and keep what was already computed ----

export class StepError extends Error {
  step: string;
  detail: string; // the reason alone, without the step name
  state: State; // snapshot of the work done before the failure
  constructor(step: string, detail: string, state: State) {
    super(`étape « ${step} » : ${detail}`);
    this.step = step;
    this.detail = detail;
    this.state = state;
  }
}

function describe(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues.map((i) => `${i.path.join(".") || "réponse"} : ${i.message}`).join(" ; ");
  if (error instanceof SyntaxError) return "réponse illisible : un objet JSON est attendu";
  return error instanceof Error ? error.message : String(error);
}

// Invalid data will not become valid by asking again the same way; a network error might.
const isTransient = (error: unknown) => !(error instanceof z.ZodError || error instanceof SyntaxError);

export async function retry<T>(attempt: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await attempt();
    } catch (error) {
      if (!isTransient(error)) throw error;
      last = error;
    }
  }
  throw last;
}

// ---- Step 1 (model): extract the trade from the notice ----

const EXTRACT = `Extrais l'opération de l'avis. Réponds par UN objet JSON :
{"isin": "12 caractères", "quantity": entier, "price": "cours en texte, avec un point"}`;

export async function extractTrade(notice: string, engine: Engine): Promise<Trade> {
  const raw = await engine(EXTRACT, [{ role: "user", content: notice }]);
  return Trade.parse(extractJson(raw));
}

// ---- Step 2 (code): the exact value of the line. No model here. ----

export function valuate(trade: Trade): Valuation {
  const value = new Decimal(trade.price).mul(trade.quantity).toFixed(2);
  return { ...trade, value };
}

// ---- Step 3 (model + code): write the comment, and check its numbers ----

// Thousands separators in French text: a plain space, U+00A0 (no-break space) and U+202F (narrow no-break space,
// what toLocaleString("fr-FR") writes), and U+2009 (thin space). A group of exactly three digits after one of them
// is read as part of the same number: "7 370,40" is one number. The limit: "120 345 titres" would also be read as one.
const SPACES = "[ \\u00a0\\u202f\\u2009]";
const numberPattern = new RegExp(`\\d+(?:${SPACES}\\d{3})*(?:[.,]\\d+)?`, "g");
const toDecimalText = (n: string) => n.replace(new RegExp(SPACES, "g"), "").replace(",", ".");

// Returns the numbers of the text that are not among the facts (the ISIN is removed first).
export function foreignNumbers(text: string, facts: string[]): string[] {
  const allowed = facts.map((f) => new Decimal(f));
  const found = text.replace(/\b[A-Z]{2}[A-Z0-9]{9}\d\b/g, "").match(numberPattern) ?? [];
  return found.filter((n) => !allowed.some((a) => a.equals(new Decimal(toDecimalText(n)))));
}

const WRITE = "Tu rédiges une phrase de commentaire pour le client. Utilise uniquement les chiffres fournis, sans conseil d'investissement.";

export async function writeComment(v: Valuation, engine: Engine, maxTurns = 2): Promise<string> {
  const facts = `Titre ${v.isin} ; quantité ${v.quantity} ; cours ${v.price} € ; valeur ${v.value} €.`;
  const messages: { role: "user" | "assistant"; content: string }[] = [{ role: "user", content: facts }];
  for (let turn = 1; turn <= maxTurns; turn++) {
    const text = (await engine(WRITE, messages)).trim();
    const foreign = foreignNumbers(text, [String(v.quantity), v.price, v.value]);
    if (foreign.length === 0) return text;
    messages.push({ role: "assistant", content: text });
    messages.push({ role: "user", content: `Ces nombres ne figurent pas dans les faits : ${foreign.join(", ")}. Réécris sans eux.` });
  }
  throw new Error(`commentaire refusé après ${maxTurns} essais : il contient des nombres absents des faits`);
}

// ---- The workflow: the order is written here, not decided by the model ----

export async function runReport(input: State, engines: Engines, log: (line: string) => void = () => {}): Promise<State> {
  const state: State = { ...input };
  const step = async <T>(name: string, run: () => Promise<T> | T): Promise<T> => {
    try {
      const result = await run();
      log(`${name} : ok`);
      return result;
    } catch (error) {
      throw new StepError(name, describe(error), { ...state });
    }
  };
  // A step whose result is already in the state is skipped: this is what makes resuming possible.
  state.trade ??= await step("extract", () => retry(() => extractTrade(state.notice, engines.extractor)));
  state.valuation ??= await step("valuate", () => valuate(state.trade!));
  state.comment ??= await step("write", () => retry(() => writeComment(state.valuation!, engines.writer)));
  return state;
}

// ---- Several notices at once: one workflow each, independent of the others ----

export async function runMany(notices: string[], enginesFor: (index: number) => Engines) {
  const settled = await Promise.allSettled(notices.map((notice, i) => runReport({ notice }, enginesFor(i))));
  const done: State[] = [];
  const failed: { index: number; step: string; reason: string }[] = [];
  settled.forEach((r, index) => {
    if (r.status === "fulfilled") done.push(r.value);
    else if (r.reason instanceof StepError) failed.push({ index, step: r.reason.step, reason: r.reason.detail });
    else throw r.reason; // not a workflow failure: a bug, not to be hidden
  });
  return { done, failed };
}

// ---- Routing: one cheap call classifies, the code picks the next step ----

export async function route(request: string, classifier: Engine, handlers: Record<string, (request: string) => Promise<string>>) {
  const category = (await classifier(`Classe la demande : ${Object.keys(handlers).join(" ou ")}. Réponds par un seul mot.`, [{ role: "user", content: request }]))
    .toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z]/g, ""); // "Marché" must give "marche", not "march"
  const handler = handlers[category];
  if (!handler) throw new Error(`catégorie inconnue : « ${category.slice(0, 40)}${category.length > 40 ? "…" : ""} »`); // a long reply is cut for readability
  return handler(request);
}
