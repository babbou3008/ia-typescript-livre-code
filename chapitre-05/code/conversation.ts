import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import type { Engine, Message } from "./engine.ts";

const History = z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() }));

// Index of the first message sent to the model: the window never starts with an assistant message.
function windowStart(history: Message[], max: number): number {
  const start = Math.max(0, history.length - max);
  return history[start]?.role === "assistant" ? start + 1 : start;
}

/** The messages sent to the model: the last ones, and always starting with a user message. */
export const lastMessages = (history: Message[], max: number): Message[] => history.slice(windowStart(history, max));

export type ConversationOptions = {
  maxMessages?: number; // size of the window sent to the model
  summarize?: boolean; // keep a summary of what falls out of the window
};

export function createConversation(engine: Engine, system: string, options: ConversationOptions = {}, start: Message[] = []) {
  const { maxMessages = 9, summarize = false } = options;
  const history: Message[] = [...start];
  let summary = "";
  let summarized = 0; // number of messages already folded into the summary

  async function foldOldMessages() {
    const outside = windowStart(history, maxMessages);
    if (!summarize || outside <= summarized) return;
    const fresh = history.slice(summarized, outside);
    const text = fresh.map((m) => `${m.role} : ${m.content}`).join("\n");
    summary = await engine(
      "Résume en trois phrases au plus, en gardant les faits utiles (noms, chiffres, décisions).",
      [{ role: "user", content: `Résumé actuel : ${summary || "(aucun)"}\nNouveaux échanges :\n${text}` }],
    );
    summarized = outside;
  }

  return {
    history: () => [...history],
    async send(question: string): Promise<string> {
      history.push({ role: "user", content: question });
      try {
        await foldOldMessages();
        const context = summary ? `${system}\nRésumé de la conversation jusqu'ici : ${summary}` : system;
        const reply = await engine(context, lastMessages(history, maxMessages));
        history.push({ role: "assistant", content: reply });
        return reply;
      } catch (error) {
        history.pop(); // a failed turn leaves no orphan question: the history keeps alternating
        throw error;
      }
    },
  };
}

export async function saveHistory(path: string, history: Message[]) {
  await writeFile(path, JSON.stringify(history, null, 2), "utf8");
}

/** A file is data from outside: it is validated like a model reply. */
export async function loadHistory(path: string): Promise<Message[]> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    return []; // first run: no history yet
  }
  const parsed = History.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error(`historique illisible : ${path}`);
  return parsed.data;
}
