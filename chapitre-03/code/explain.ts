import type { Engine } from "./engine.ts";

export const MAX_WORDS = 25;

// A system prompt says who the model is, what format to produce, and what to do when it cannot answer.
// The exit door ("inconnu") matters: code can detect it, whereas a polite invention cannot be detected.
export const SYSTEM = [
  "Tu es un pédagogue de la finance.",
  `Réponds en français, en une seule phrase de ${MAX_WORDS} mots au plus, sans jargon.`,
  "Si tu ne connais pas le terme, ou s'il n'existe pas, réponds exactement : inconnu",
].join("\n");

export type Explanation = { term: string; answer: string; known: boolean; withinLimit: boolean };

const countWords = (text: string): number => text.split(/\s+/).filter(Boolean).length;

const isUnknown = (answer: string): boolean => answer.trim().toLowerCase().replace(/[.!]+$/, "") === "inconnu";

// One call: one system prompt, one user message, one text back.
// The prompt asks for a format; the code checks it, because asking is not enough.
export async function explain(term: string, engine: Engine): Promise<Explanation> {
  const answer = (await engine(SYSTEM, [{ role: "user", content: `Explique : ${term}` }])).trim();
  return { term, answer, known: !isUnknown(answer), withinLimit: countWords(answer) <= MAX_WORDS };
}
