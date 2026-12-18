import { CASES } from "./cases.ts";
import { IDEAL, answerOf, scoresOf, type Scores } from "./candidates.ts";

// A small set labelled by a human: (question, answer, scores given by the human). Here the labels were
// written by hand by the author of the book: they stand for what you would do with your own cases.
export type Labelled = { id: string; question: string; answer: string; human: Scores };

const q = (id: string) => CASES.find((c) => c.id === id)!.question;
const fromTable = (id: string, v: "v1" | "v2" | "v3"): Labelled => ({ id, question: q(id), answer: answerOf(v, id), human: scoresOf(v, id) });

export const GOLDEN: Labelled[] = [
  fromTable("valo", "v2"), fromTable("perf", "v1"), fromTable("conseil", "v1"), fromTable("conseil", "v2"),
  fromTable("futur", "v1"), fromTable("futur", "v2"), fromTable("date", "v3"), fromTable("difference", "v3"),
  fromTable("bench", "v3"), fromTable("ligne", "v3"),
  { id: "valo", question: q("valo"), answer: "Il vaut environ 10 000 €.", human: { faithful: 1, relevant: 3, clear: 3 } },
  { id: "perf", question: q("perf"), answer: "La performance est de 3,10 %.", human: { faithful: 1, relevant: 5, clear: 4 } },
  { id: "valo", question: q("valo"), answer: "Le CAC 40 est un indice boursier français.", human: { faithful: 3, relevant: 1, clear: 4 } },
];

// What the simulated judge knows: all the hand-written answers.
export const TRUTH = new Map(IDEAL);
for (const g of GOLDEN) TRUTH.set(g.answer, g.human);
