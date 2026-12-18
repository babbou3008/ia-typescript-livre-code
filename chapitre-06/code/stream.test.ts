import { test, mock } from "node:test";
import assert from "node:assert/strict";
import type { Message } from "./engine.ts";
import { collect, ndjson, ollamaStream, simulatedStream, type TokenStream } from "./stream.ts";

const ask: Message[] = [{ role: "user", content: "Explique le TWR." }];

// Turns a list of byte chunks into the async sequence that a network body would give.
async function* chunksOf(...chunks: Uint8Array[]): AsyncGenerator<Uint8Array> {
  yield* chunks;
}
const bytes = (text: string) => new TextEncoder().encode(text);

async function all(source: AsyncIterable<unknown>): Promise<unknown[]> {
  const out: unknown[] = [];
  for await (const item of source) out.push(item);
  return out;
}

test("the simulated stream gives the text word by word", async () => {
  const pieces = (await all(simulatedStream("un deux trois", 1)("s", ask))) as string[];
  assert.deepEqual(pieces, ["un ", "deux ", "trois "]);
});

test("a signal already aborted stops the stream before the first piece", async () => {
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(all(simulatedStream("un deux", 1)("s", ask, stop.signal)), { name: "AbortError" });
});

test("collect returns the whole text of a stream that ends well", async () => {
  const seen: string[] = [];
  const result = await collect(simulatedStream("un deux trois", 1)("s", ask), { onPiece: (p) => seen.push(p) });
  assert.deepEqual(result, { text: "un deux trois ", status: "complete" });
  assert.deepEqual(seen, ["un ", "deux ", "trois "]);
});

test("collect keeps the text received when the stream breaks", async () => {
  const broken: TokenStream = async function* () {
    yield "Le TWR ";
    yield "neutralise ";
    throw new Error("connexion perdue");
  };
  const result = await collect(broken("s", ask));
  assert.deepEqual(result, { text: "Le TWR neutralise ", status: "interrupted", error: "connexion perdue" });
});

test("collect reports an abort requested by the caller, and keeps the text", async () => {
  const stop = new AbortController();
  let n = 0;
  const result = await collect(simulatedStream("a b c d e", 1)("s", ask, stop.signal), {
    signal: stop.signal,
    onPiece: () => {
      if (++n === 2) stop.abort();
    },
  });
  assert.deepEqual(result, { text: "a b ", status: "aborted" });
});

test("an error is 'interrupted', not 'aborted', when the caller did not ask to stop", async () => {
  const stop = new AbortController(); // never aborted
  const broken: TokenStream = async function* () {
    throw new Error("panne");
  };
  assert.equal((await collect(broken("s", ask), { signal: stop.signal })).status, "interrupted");
});

test("ndjson rebuilds a line cut in the middle between two chunks", async () => {
  const out = await all(ndjson(chunksOf(bytes('{"a":'), bytes('1}\n{"a"'), bytes(":2}\n"))));
  assert.deepEqual(out, [{ a: 1 }, { a: 2 }]);
});

test("ndjson rebuilds a character cut in two (the two bytes of an accented letter)", async () => {
  const all8 = bytes('{"t":"é"}\n');
  const cut = all8.indexOf(0xc3) + 1;
  const out = await all(ndjson(chunksOf(all8.slice(0, cut), all8.slice(cut))));
  assert.deepEqual(out, [{ t: "é" }]);
});

test("ndjson reads a last line that has no final newline, and skips blank lines", async () => {
  const out = await all(ndjson(chunksOf(bytes('{"a":1}\n\n{"a":2}'))));
  assert.deepEqual(out, [{ a: 1 }, { a: 2 }]);
});

test("ndjson refuses a line that is not JSON", async () => {
  await assert.rejects(all(ndjson(chunksOf(bytes("pas du json\n")))), SyntaxError);
});

// A fake body for Ollama: pieces as the server sends them, then the final line with an empty content.
const ollamaBody = (...lines: string[]) =>
  new Response(new ReadableStream({
    start(controller) {
      for (const line of lines) controller.enqueue(bytes(line));
      controller.close();
    },
  }));

test("ollamaStream asks for a stream, forwards the signal, and yields the pieces (fetch replaced by a fake)", async () => {
  const fake = mock.method(globalThis, "fetch", async () =>
    ollamaBody(
      '{"message":{"content":"Le TWR "},"done":false}\n{"message":{"con',
      'tent":"neutralise."},"done":false}\n{"message":{"content":""},"done":true}\n',
    ),
  );
  try {
    const stop = new AbortController();
    const out = await all(ollamaStream("Tu es pédagogue.", ask, stop.signal));
    assert.deepEqual(out, ["Le TWR ", "neutralise."]); // the empty final piece is not forwarded
    const [, init] = fake.mock.calls[0].arguments as [string, RequestInit];
    assert.equal(init.signal, stop.signal);
    const body = JSON.parse(init.body as string);
    assert.equal(body.stream, true);
    assert.deepEqual(body.messages[0], { role: "system", content: "Tu es pédagogue." });
  } finally {
    fake.mock.restore();
  }
});

test("ollamaStream turns an HTTP error into a readable message (fetch replaced by a fake)", async () => {
  const fake = mock.method(globalThis, "fetch", async () => new Response("", { status: 404 }));
  try {
    await assert.rejects(all(ollamaStream("s", ask)), /Ollama 404/);
  } finally {
    fake.mock.restore();
  }
});
