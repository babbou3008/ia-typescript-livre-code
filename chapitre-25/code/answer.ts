import { findAdvice, findUnsupportedNumbers, type Quantity } from "./checks.ts";
import { type Engine, type Message } from "./engine.ts";
import { findLeaks, UNTRUSTED_RULE, wrapUntrusted } from "./guard.ts";
import { type NoteHit, type NoteIndex } from "./rag.ts";

// Adapted from src/agent/rag.ts of PortfolioLab (RAG_SYSTEM, ragPrompt, answerFromNotes). The generation goes
// through the engine of the book instead of the Anthropic SDK; the checks on the answer and the refusal
// without a model call are added here.

export const NOT_FOUND = "Je ne trouve pas cette information dans vos documents.";

export const RAG_SYSTEM = "Tu réponds en français, uniquement à partir des extraits fournis, en citant la source entre crochets " +
  "après chaque affirmation, par exemple [note-demo-energie.md]. Si l'information n'y est pas, réponds exactement : " +
  `« ${NOT_FOUND} » ` + UNTRUSTED_RULE;

/** The message sent to the model: the passages found, framed as external data, then the question. */
export function ragPrompt(question: string, hits: NoteHit[]) {
  return `Extraits :\n${hits.map((h) => wrapUntrusted(h.source, h.extrait)).join("\n")}\n\nQuestion : ${question}`;
}

const CITATION = /\[([^\[\]]+)\]/g;

/** Problems of an answer, given what it may rely on (a text, or quantities already typed, as the results of a tool)
 *  and the sources it may cite. Empty list = accepted.
 *  The same function checks the answer of the RAG (chapter 25.4) and the final answer of an agent (25.6). */
export function checkAnswer(answer: string, evidence: string | Quantity[], sources: string[]): string[] {
  if (answer.trim() === NOT_FOUND) return [];
  const problems: string[] = [];
  const cited = [...answer.matchAll(CITATION)].map((m) => m[1]);
  if (cited.length === 0) problems.push("aucune source citée entre crochets");
  const unknown = [...new Set(cited.filter((c) => !sources.includes(c)))];
  if (unknown.length) problems.push(`sources citées qui n'ont pas été retrouvées : ${unknown.join(", ")}`);
  const numbers = findUnsupportedNumbers(answer.replace(CITATION, ""), evidence);
  if (numbers.length) problems.push(`nombres absents des extraits : ${numbers.join(", ")}`);
  const advice = findAdvice(answer);
  if (advice.length) problems.push(`formulations de conseil : ${advice.join(", ")}`);
  const leaks = findLeaks(answer);
  if (leaks.length) problems.push(`lien, image ou clé dans la réponse : ${leaks.join(", ")}`);
  return problems;
}

export type NoteAnswer = {
  question: string;
  hits: NoteHit[];                                   // everything found, shown to the user before the answer
  answer: string;
  cited: { source: string; extrait: string }[];      // the passages behind the sources the answer cites
  calledModel: boolean;
};

type Options = { k?: number; minScore?: number; maxAttempts?: number; log?: (message: string) => void };

/** Search, then answer from the passages only. No passage close enough: the answer is the refusal, with no model call. */
export async function answerFromNotes(
  engine: Engine,
  index: NoteIndex,
  question: string,
  { k = 4, minScore = 0.1, maxAttempts = 2, log = () => {} }: Options = {},
): Promise<NoteAnswer> {
  const hits = (await index.search(question, k)).filter((h) => Number(h.score) >= minScore);
  if (hits.length === 0) return { question, hits, answer: NOT_FOUND, cited: [], calledModel: false };
  for (const h of hits.filter((x) => x.suspect)) log(`passage suspect dans ${h.source} : traité comme une donnée`);

  const evidence = `${question}\n${hits.map((h) => h.extrait).join("\n")}`;
  const sources = [...new Set(hits.map((h) => h.source))];
  const messages: Message[] = [{ role: "user", content: ragPrompt(question, hits) }];
  for (let attempt = 1; ; attempt++) {
    const answer = (await engine(RAG_SYSTEM, messages)).trim();
    const problems = checkAnswer(answer, evidence, sources);
    if (problems.length === 0) {
      const cited = [...new Set([...answer.matchAll(CITATION)].map((m) => m[1]))]
        .map((source) => ({ source, extrait: hits.find((h) => h.source === source)!.extrait }));
      return { question, hits, answer, cited, calledModel: true };
    }
    log(`essai ${attempt} refusé : ${problems.join(" ; ")}`);
    if (attempt >= maxAttempts) throw new Error(`réponse impossible : ${problems.join(" ; ")}`);
    messages.push(
      { role: "assistant", content: answer },
      { role: "user", content: `Réponse refusée (${problems.join(" ; ")}). Réponds de nouveau, uniquement à partir des extraits, en citant les sources entre crochets.` },
    );
  }
}

const flat = (s: string) => s.replace(/\s+/g, " ").trim();

/** The window of the passage that shares the most words (5 letters or more) with `text` (question or answer),
 *  so that the user sees the part that matters and not the beginning of a long passage. */
export function snippet(passage: string, text: string, width = 100): string {
  const p = flat(passage);
  const words = [...new Set(flat(text.replace(CITATION, "")).toLowerCase().split(/[^\p{L}\p{N}]+/u))]
    .filter((w) => w.length >= 5).map((w) => w.replace(/s$/, ""));
  let best = 0;
  let bestScore = -1;
  for (let start = 0; start < Math.max(1, p.length - width + 1); start += 5) {
    const window = p.slice(start, start + width).toLowerCase();
    const score = words.filter((w) => window.includes(w)).length;
    if (score > bestScore) [best, bestScore] = [start, score];
  }
  const end = Math.min(p.length, best + width);
  return `${best > 0 ? "…" : ""}${p.slice(best, end)}${end < p.length ? "…" : ""}`;
}

/** What the user sees: the passages first, then the answer, then the passages behind each cited source. */
export function showAnswer(a: NoteAnswer): string {
  const lines = ["Passages retrouvés :"];
  if (a.hits.length === 0) lines.push("  (aucun passage assez proche)");
  for (const h of a.hits) lines.push(`  ${h.source} (score ${h.score})${h.suspect ? " [passage suspect : signalé, mais transmis au modèle comme donnée]" : ""} : ${snippet(h.extrait, a.question, 70)}`);
  lines.push("", `Réponse : ${a.answer}`);
  if (a.cited.length) {
    lines.push("", "Sources citées :");
    a.cited.forEach((c, i) => lines.push(`  ${i + 1}. ${c.source} : « ${snippet(c.extrait, a.answer)} »`));
  }
  return lines.join("\n");
}
