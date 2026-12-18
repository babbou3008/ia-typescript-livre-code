import Anthropic from "@anthropic-ai/sdk";
import { fileMessage } from "./blocks.ts";

// Not executed for this chapter (no API key, no network): checked by the compiler only.
const client = new Anthropic(); // reads ANTHROPIC_API_KEY
const MODEL = process.env.API_MODEL ?? "claude-haiku-5-5";

// Asks a question about a PDF or an image sent as a block. With citations enabled on a PDF,
// the text blocks of the reply can carry the page numbers the answer relies on.
export async function askFile(bytes: Uint8Array, question: string) {
  const r = await client.messages.create({
    model: MODEL,
    max_tokens: 1000,
    messages: [fileMessage(bytes, question)],
  });
  const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const pages = r.content.flatMap((b) =>
    b.type === "text" ? (b.citations ?? []).flatMap((c) => (c.type === "page_location" ? [c.start_page_number] : [])) : [],
  );
  return { text, pages: [...new Set(pages)] };
}
