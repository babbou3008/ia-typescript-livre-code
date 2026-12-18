import { z } from "zod";
import { extractJson, type Engine, type Message } from "./engine.ts";

// The shape we want, and the proof the model must give.
export const Notice = z.object({
  isin: z.string().length(12),
  quantity: z.number().int().positive(),
  price: z.number().positive(),
  evidence: z.string().min(1), // the sentence of the source text that justifies the values
});
export type Notice = z.infer<typeof Notice>;

const SYSTEM = `Extrais les champs de l'avis d'opéré placé entre <avis>.
Réponds par un seul objet JSON conforme à ce JSON Schema, sans texte autour.
Dans "evidence", recopie mot pour mot la phrase de l'avis qui contient l'ISIN, la quantité et le cours.
${JSON.stringify(z.toJSONSchema(Notice))}`;

// Collapses spaces and line breaks, so that a quote survives the reformatting.
const flat = (s: string) => s.replace(/\s+/g, " ").trim();

// Numbers as a French notice writes them: 61,42 or 61.42; 1 200 or 1200.
const spaces = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");   // non-breaking spaces become plain spaces
const spellings = (n: number) => [String(n), String(n).replace(".", ","), n.toFixed(2), n.toFixed(2).replace(".", ","),
  spaces(n.toLocaleString("fr-FR")), spaces(n.toLocaleString("fr-FR", { minimumFractionDigits: 2 }))]; // 33,10 keeps its zero

// True if the number appears as a whole: 120 is not found in 1200 nor in 61,20.
const hasNumber = (text: string, spelling: string) =>
  new RegExp(`(?<![\\d.,])${spelling.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\d|[.,]\\d)`).test(text);

/** Returns the problems found (empty list = the values are backed by the text). */
export function checkEvidence(notice: Notice, text: string): string[] {
  const problems: string[] = [];
  const quote = flat(notice.evidence);
  if (!flat(text).includes(quote)) problems.push("la citation ne figure pas dans l'avis");
  const compact = spaces(quote);
  if (!compact.includes(notice.isin)) problems.push("l'ISIN n'est pas dans la citation");
  if (!spellings(notice.quantity).some((s) => hasNumber(compact, s))) problems.push("la quantité n'est pas dans la citation");
  if (!spellings(notice.price).some((s) => hasNumber(compact, s))) problems.push("le cours n'est pas dans la citation");
  return problems;
}

function readReply(raw: string, text: string): { notice?: Notice; error?: string } {
  let json: unknown;
  try {
    json = extractJson(raw);
  } catch {
    return { error: "JSON illisible" };
  }
  const parsed = Notice.safeParse(json);
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join(" ; ") };
  }
  const problems = checkEvidence(parsed.data, text);
  return problems.length ? { error: problems.join(" ; ") } : { notice: parsed.data };
}

export async function extract(
  text: string,
  engine: Engine,
  maxAttempts = 3,
  log: (message: string) => void = () => {},
): Promise<Notice> {
  const messages: Message[] = [{ role: "user", content: `<avis>${text}</avis>` }];
  for (let attempt = 1; ; attempt++) {
    const raw = await engine(SYSTEM, messages);
    const { notice, error } = readReply(raw, text);
    if (notice) return notice;
    log(`essai ${attempt} refusé : ${error}`);
    if (attempt >= maxAttempts) throw new Error(`extraction impossible : ${error}`);
    messages.push(
      { role: "assistant", content: raw },
      { role: "user", content: `Réponse refusée (${error}). Renvoie uniquement le JSON corrigé.` },
    );
  }
}
