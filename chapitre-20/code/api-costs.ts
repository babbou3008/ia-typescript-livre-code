import Anthropic from "@anthropic-ai/sdk";
import type { Usage } from "./budget.ts";

// Not executed for this chapter (no API key, no network): checked by the compiler only.
const client = new Anthropic(); // reads ANTHROPIC_API_KEY
const MODEL = process.env.API_MODEL ?? "claude-haiku-5-5";
const LONG_RULES = "…le règlement complet du fonds, des milliers de mots, identique à chaque appel…";

// The exact figures come back with each reply: add them to the ledger instead of estimating.
export function addApiUsage(total: Usage, usage: Anthropic.Usage): void {
  total.requests++;
  total.inputTokens += usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
  total.outputTokens += usage.output_tokens;
}

// 1. Count the tokens BEFORE paying for the call.
export async function estimate(text: string): Promise<number> {
  const { input_tokens } = await client.messages.countTokens({ model: MODEL, messages: [{ role: "user", content: text }] });
  return input_tokens;
}

// 2. Prompt caching: the long stable prefix is marked; later calls read it at a reduced price.
export async function askWithCache(question: string) {
  const r = await client.messages.create({
    model: MODEL,
    max_tokens: 500,
    system: [{ type: "text", text: LONG_RULES, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: question }],
  });
  // First call: cache_creation_input_tokens > 0. Next calls, shortly after: cache_read_input_tokens > 0.
  console.log({ written: r.usage.cache_creation_input_tokens, read: r.usage.cache_read_input_tokens, input: r.usage.input_tokens });
  return r;
}

// 3. Batch: many independent requests, handled later, for a reduced price.
export async function submitBatch(questions: string[]): Promise<string> {
  const batch = await client.messages.batches.create({
    requests: questions.map((q, i) => ({
      custom_id: `q-${i}`,
      params: { model: MODEL, max_tokens: 300, messages: [{ role: "user" as const, content: q }] },
    })),
  });
  return batch.id; // later: client.messages.batches.retrieve(id), then the results once the batch has ended
}
