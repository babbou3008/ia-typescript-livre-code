import type { Message } from "./engine.ts";

// A stream engine: same inputs as Engine, plus a signal to stop, and a sequence of text pieces as output.
export type TokenStream = (system: string, messages: Message[], signal?: AbortSignal) => AsyncGenerator<string>;

// 1. Simulation: one word at a time, with a pause. Like a real stream, it stops when the signal says so.
export const simulatedStream = (text: string, delayMs = 30): TokenStream =>
  async function* (_system, _messages, signal) {
    for (const word of text.split(" ")) {
      signal?.throwIfAborted();
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      signal?.throwIfAborted();
      yield word + " ";
    }
  };

// 2. Claude API: the SDK parses the server-sent events, we keep the pieces of text.
export const apiStream: TokenStream = async function* (system, messages, signal) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const stream = new Anthropic().messages.stream(
    { model: process.env.API_MODEL ?? "claude-haiku-5-5", max_tokens: 800, system, messages },
    { signal },
  );
  for await (const event of stream) {
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield event.delta.text;
  }
};

// Reads a sequence of byte chunks that carries one JSON object per line (NDJSON).
// The network cuts the data anywhere: in the middle of a line, even in the middle of a character.
export async function* ndjson(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<unknown> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of chunks) {
    buffer += decoder.decode(chunk, { stream: true }); // keeps half a character until the other half arrives
    const lines = buffer.split("\n");
    buffer = lines.pop()!; // the last piece may be an incomplete line: keep it for the next chunk
    for (const line of lines) if (line.trim()) yield JSON.parse(line);
  }
  buffer += decoder.decode();
  if (buffer.trim()) yield JSON.parse(buffer); // a last line without a final newline
}

// 3. Ollama: local model, one JSON line per piece.
export const ollamaStream: TokenStream = async function* (system, messages, signal) {
  const res = await fetch("http://127.0.0.1:11434/api/chat", {
    method: "POST",
    signal,
    body: JSON.stringify({
      model: process.env.OLLAMA_MODEL ?? "mistral", stream: true,
      messages: [{ role: "system", content: system }, ...messages],
    }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status} : est-il lancé, le modèle téléchargé ?`);
  for await (const line of ndjson(res.body!)) {
    const piece = (line as { message?: { content?: string } }).message?.content;
    if (piece) yield piece;
  }
};

export type StreamResult = {
  text: string; // everything received, even if the stream did not end well
  status: "complete" | "aborted" | "interrupted";
  error?: string;
};

// Consumes a stream: shows each piece at once (onPiece), and always returns what was received.
export async function collect(
  stream: AsyncIterable<string>,
  options: { signal?: AbortSignal; onPiece?: (piece: string) => void } = {},
): Promise<StreamResult> {
  let text = "";
  try {
    for await (const piece of stream) {
      text += piece;
      options.onPiece?.(piece);
    }
    return { text, status: "complete" };
  } catch (e) {
    // The signal tells whether it was us who stopped: more reliable than the name of the error.
    if (options.signal?.aborted) return { text, status: "aborted" };
    return { text, status: "interrupted", error: (e as Error).message };
  }
}
