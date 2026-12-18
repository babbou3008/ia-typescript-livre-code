import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Engine, type Message } from "./engine.ts";
import { createConversation, lastMessages, loadHistory, saveHistory } from "./conversation.ts";

// An engine that records what it receives and answers "réponse n".
function recorder() {
  const calls: { system: string; messages: Message[] }[] = [];
  const engine: Engine = async (system, messages) => {
    calls.push({ system, messages: [...messages] });
    return `réponse ${calls.length}`;
  };
  return { engine, calls };
}

test("the model gets the whole history at each turn", async () => {
  const { engine, calls } = recorder();
  const chat = createConversation(engine, "S");
  await chat.send("a");
  await chat.send("b");
  assert.deepEqual(calls[1].messages.map((m) => m.content), ["a", "réponse 1", "b"]);
});

test("the window is bounded and starts with a user message", async () => {
  const { engine, calls } = recorder();
  const chat = createConversation(engine, "S", { maxMessages: 4 });
  for (const q of ["1", "2", "3", "4"]) await chat.send(q);
  const last = calls.at(-1)!.messages;
  assert.ok(last.length <= 4);
  assert.equal(last[0].role, "user");
  assert.equal(chat.history().length, 8, "the full history is kept in memory");
});

test("lastMessages drops a leading assistant message", () => {
  const h: Message[] = [
    { role: "user", content: "1" }, { role: "assistant", content: "2" },
    { role: "user", content: "3" }, { role: "assistant", content: "4" }, { role: "user", content: "5" },
  ];
  assert.deepEqual(lastMessages(h, 4).map((m) => m.content), ["3", "4", "5"]);
});

test("what falls out of the window is kept as a summary", async () => {
  const { engine, calls } = recorder();
  const chat = createConversation(engine, "S", { maxMessages: 3, summarize: true });
  for (const q of ["1", "2", "3"]) await chat.send(q);
  const final = calls.at(-1)!;
  assert.match(final.system, /Résumé de la conversation jusqu'ici : réponse \d/);
  assert.ok(final.messages.length <= 3);
});

test("no message is lost between the window and the summary", async () => {
  const seen: string[] = [];
  const engine: Engine = async (system, messages) => {
    if (system.startsWith("Résume")) seen.push(messages[0].content);
    return `réponse ${seen.length}`;
  };
  const chat = createConversation(engine, "S", { maxMessages: 4, summarize: true });
  for (const q of ["q1", "q2", "q3"]) await chat.send(q);
  // With 4 messages, the window would start on an answer: it starts one message later, so q1 and its answer go to the summary.
  const folded = seen.join("\n");
  assert.match(folded, /user : q1/);
  assert.match(folded, /assistant : réponse/);
});

test("a failed turn leaves no orphan question", async () => {
  let fail = true;
  const engine: Engine = async () => {
    if (fail) throw new Error("réseau coupé");
    return "ok";
  };
  const chat = createConversation(engine, "S");
  await assert.rejects(chat.send("a"), /réseau coupé/);
  assert.equal(chat.history().length, 0);
  fail = false;
  await chat.send("a");
  assert.deepEqual(chat.history().map((m) => m.role), ["user", "assistant"]);
});

test("the history survives a restart", async () => {
  const dir = await mkdtemp(join(tmpdir(), "chat-"));
  const path = join(dir, "history.json");
  const { engine } = recorder();
  const chat = createConversation(engine, "S");
  await chat.send("a");
  await saveHistory(path, chat.history());
  const again = createConversation(engine, "S", {}, await loadHistory(path));
  assert.equal(again.history().length, 2);
});

test("a missing file gives an empty history, a corrupted one is refused", async () => {
  const dir = await mkdtemp(join(tmpdir(), "chat-"));
  assert.deepEqual(await loadHistory(join(dir, "none.json")), []);
  const bad = join(dir, "bad.json");
  await writeFile(bad, '[{"role":"robot","content":1}]', "utf8");
  await assert.rejects(loadHistory(bad), /historique illisible/);
});
