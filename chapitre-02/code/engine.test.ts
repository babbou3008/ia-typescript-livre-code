import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { api, chooseEngine, extractJson, ollama, simulated, subscription, type Message } from "./engine.ts";

const ask: Message[] = [{ role: "user", content: "Explique le TWR." }];

// Runs a function with some environment variables set, then restores them.
async function withEnv(vars: Record<string, string | undefined>, fn: () => unknown | Promise<unknown>) {
  const saved: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) saved[k] = process.env[k];
  try {
    for (const [k, v] of Object.entries(vars)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("simulated replays its replies in order", async () => {
  const engine = simulated(["a", "b"]);
  assert.equal(await engine("s", ask), "a");
  assert.equal(await engine("s", ask), "b");
});

test("simulated refuses to answer once its script is exhausted", async () => {
  const engine = simulated(["a"]);
  await engine("s", ask);
  await assert.rejects(engine("s", ask), /plus de réponse prévue/);
});

test("two simulated engines do not share their position", async () => {
  const one = simulated(["x"]);
  const two = simulated(["x"]);
  assert.equal(await one("s", ask), "x");
  assert.equal(await two("s", ask), "x");
});

test("chooseEngine defaults to the simulation", async () => {
  await withEnv({ ENGINE: undefined }, async () => {
    assert.equal(await chooseEngine(["ok"])("s", ask), "ok");
  });
});

test("chooseEngine refuses an unknown engine name", async () => {
  await withEnv({ ENGINE: "mistral" }, () => {
    assert.throws(() => chooseEngine(), /ENGINE inconnu : mistral/);
  });
});

test("the engine name is case sensitive", async () => {
  await withEnv({ ENGINE: "Simulated" }, () => {
    assert.throws(() => chooseEngine(), /ENGINE inconnu : Simulated/);
  });
});

test("an empty ENGINE is refused, not silently replaced by the simulation", async () => {
  await withEnv({ ENGINE: "" }, () => {
    assert.throws(() => chooseEngine(), /ENGINE inconnu/);
  });
});

test("chooseEngine returns the real engines without calling them", async () => {
  await withEnv({ ENGINE: "subscription" }, () => assert.equal(chooseEngine(), subscription));
  await withEnv({ ENGINE: "api" }, () => assert.equal(chooseEngine(), api));
  await withEnv({ ENGINE: "ollama" }, () => assert.equal(chooseEngine(), ollama));
});

test("extractJson ignores the text around the object", () => {
  assert.deepEqual(extractJson('Voici : {"a":1} Bonne journée !'), { a: 1 });
  assert.deepEqual(extractJson('```json\n{"a":{"b":2}}\n```'), { a: { b: 2 } });
});

test("extractJson fails when there is no object, or two of them", () => {
  assert.throws(() => extractJson("Pas de JSON ici."), SyntaxError);
  assert.throws(() => extractJson('{"a":1} puis {"b":2}'), SyntaxError);
});

test("subscription reports a missing claude executable", async () => {
  await withEnv({ CLAUDE_BIN: "claude-n-existe-pas" }, async () => {
    await assert.rejects(subscription("s", ask), /claude introuvable/);
  });
});

test("ollama sends the system prompt first, then the messages (fetch replaced by a fake)", async () => {
  const fake = mock.method(globalThis, "fetch", async () =>
    new Response(JSON.stringify({ message: { content: "réponse locale" } }), { status: 200 }),
  );
  try {
    await withEnv({ OLLAMA_MODEL: "mon-modele" }, async () => {
      assert.equal(await ollama("Tu es pédagogue.", ask), "réponse locale");
    });
    const [url, init] = fake.mock.calls[0].arguments as [string, RequestInit];
    assert.equal(url, "http://127.0.0.1:11434/api/chat");
    const body = JSON.parse(init.body as string);
    assert.equal(body.model, "mon-modele");
    assert.equal(body.stream, false);
    assert.deepEqual(body.messages, [{ role: "system", content: "Tu es pédagogue." }, ...ask]);
  } finally {
    fake.mock.restore();
  }
});

test("ollama turns an HTTP error into a readable message (fetch replaced by a fake)", async () => {
  const fake = mock.method(globalThis, "fetch", async () => new Response("", { status: 404 }));
  try {
    await assert.rejects(ollama("s", ask), /Ollama 404/);
  } finally {
    fake.mock.restore();
  }
});
