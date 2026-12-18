import { z } from "zod";
import { agent, tool, type Tool } from "./agent.ts";
import type { Engine, Message } from "./engine.ts";
import { unsupportedNumbers } from "./guard.ts";
import { Fact, FactStore, KEEP_RECENT, splitHistory, SUMMARY_SYSTEM, summaryPrompt, withSummary } from "./memory.ts";
import { portfolioTools } from "./portfolio.ts";
import type { Repo } from "./repo.ts";

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
// A quote of two or three letters ("mon", "PEA") is in almost any message: it proves nothing. Ten characters is a choice of this book, not a standard.
const MIN_QUOTE = 10;

// The portfolio tools (read-only) plus the only tool that writes: saving a preference.
export function analystTools(repo: Repo, store: FactStore): Record<string, Tool> {
  const tools: Record<string, Tool> = Object.fromEntries(
    portfolioTools(repo).map((t) => [t.name, tool(t.input, t.description, (args) => t.run(args))]),
  );
  tools.remember_preference = tool(
    z.object({ fact: Fact, quote: z.string().min(MIN_QUOTE) }),
    "Enregistre une préférence durable, UNIQUEMENT si l'utilisateur l'a formulée lui-même dans un de ses messages. " +
      'Arguments : {"fact": {"key": "percent_decimals", "value": 1}, "quote": "mots exacts de l\'utilisateur, 10 caractères au moins"}. ' +
      "Clés : percent_decimals (entier 0 à 3), tone (\"concise\" ou \"detailed\"), preferred_portfolio (uuid), watch_isin (ISIN).",
    ({ fact }) => {
      store.remember(fact);
      return `enregistré : ${fact.key}`;
    },
    {
      sensitive: true,
      // The quote must be found in a real message of the user, not in a tool result or a document.
      precheck: ({ quote }, ctx) => {
        if (squash(quote).length < MIN_QUOTE) throw new Error(`citation trop courte (${MIN_QUOTE} caractères au moins, espaces compris) : rien n'est enregistré`);
        if (!ctx.userMessages.some((m) => squash(m).includes(squash(quote)))) {
          throw new Error("la citation ne figure dans aucun message de l'utilisateur : rien n'est enregistré");
        }
      },
    },
  );
  return tools;
}

export type SessionOptions = {
  engine: Engine;
  summarizer?: Engine;
  tools: Record<string, Tool>;
  store: FactStore;
  approve?: (name: string, args: unknown) => Promise<boolean>;
  keepRecent?: number;
  log?: (line: string) => void;
};

// A conversation: short-term memory (summary + recent exchanges) and long-term memory (the fact store).
export class Session {
  private history: Message[] = [];
  private summary = "";
  private userMessages: string[] = [];
  private toolResults: string[] = [];
  private o: SessionOptions;
  constructor(options: SessionOptions) {
    this.o = options;
  }

  async ask(question: string): Promise<string> {
    this.userMessages.push(question);
    const { answer, toolResults } = await agent(
      [...withSummary(this.summary, this.history), { role: "user", content: question }],
      this.o.engine,
      this.o.tools,
      {
        context: { userMessages: this.userMessages },
        system: this.o.store.promptLines(), // read at each question: a preference saved a moment ago applies at once
        approve: this.o.approve,
        log: this.o.log,
        // Allowed numbers: this session's tool results and the user's own words. The summary is not a source.
        verify: (text, thisTurn) => {
          const bad = unsupportedNumbers(text, [...this.toolResults, ...thisTurn, ...this.userMessages]);
          return bad.length ? `chiffres sans source dans la réponse : ${bad.join(", ")}. Utilise uniquement les résultats des outils` : null;
        },
      },
    );
    this.toolResults.push(...toolResults);
    this.history.push({ role: "user", content: question }, { role: "assistant", content: answer });
    await this.compact();
    return answer;
  }

  private async compact() {
    const { older, recent } = splitHistory(this.history, this.o.keepRecent ?? KEEP_RECENT);
    if (older.length === 0) return;
    this.summary = await (this.o.summarizer ?? this.o.engine)(SUMMARY_SYSTEM, [{ role: "user", content: summaryPrompt(this.summary, older) }]);
    this.history = recent;
  }
}
