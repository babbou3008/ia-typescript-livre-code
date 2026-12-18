import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import type { Message } from "./engine.ts";
import { apiStream, collect } from "./stream.ts";

// What this file tests: our reading of the SDK's events (apiStream), against a local fake server
// that speaks server-sent events. The fake server was written from the documented shape of the events;
// it is NOT a recording of the real service, so it proves nothing about the real API.
const ask: Message[] = [{ role: "user", content: "Explique le TWR." }];

const event = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
const textDelta = (text: string) => event("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } });

const opening =
  event("message_start", {
    type: "message_start",
    message: { id: "msg_test", type: "message", role: "assistant", model: "fake", content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } },
  }) + event("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });

const closing =
  event("content_block_stop", { type: "content_block_stop", index: 0 }) +
  event("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } }) +
  event("message_stop", { type: "message_stop" });

// Starts a fake server; `script` decides what to write. Sets the variables the SDK reads, then restores them.
async function withFakeApi(script: (res: ServerResponse) => void | Promise<void>, run: () => Promise<void>) {
  const server = createServer((req, res) => {
    req.resume();
    res.writeHead(200, { "content-type": "text/event-stream" });
    void script(res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const saved = { url: process.env.ANTHROPIC_BASE_URL, key: process.env.ANTHROPIC_API_KEY };
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.ANTHROPIC_API_KEY = "cle-de-test";
  try {
    await run();
  } finally {
    for (const [name, value] of [["ANTHROPIC_BASE_URL", saved.url], ["ANTHROPIC_API_KEY", saved.key]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test("apiStream yields only the text pieces of the events (fake server)", async () => {
  await withFakeApi(
    (res) => void res.end(opening + textDelta("Le TWR ") + textDelta("neutralise ") + textDelta("les flux.") + closing),
    async () => {
      const result = await collect(apiStream("s", ask));
      assert.deepEqual(result, { text: "Le TWR neutralise les flux.", status: "complete" });
    },
  );
});

test("apiStream stops when the signal is aborted, and keeps the text received (fake server)", async () => {
  await withFakeApi(
    // The server sends two pieces, then keeps the connection open without ending the answer.
    (res) => void res.write(opening + textDelta("Le TWR ") + textDelta("neutralise ")),
    async () => {
      const stop = new AbortController();
      const result = await collect(apiStream("s", ask, stop.signal), {
        signal: stop.signal,
        onPiece: (piece) => {
          if (piece === "neutralise ") stop.abort();
        },
      });
      assert.deepEqual(result, { text: "Le TWR neutralise ", status: "aborted" });
    },
  );
});
