// Canonical engine of the book (chapter 2). Chapters may copy a subset of it.
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";

export type Message = { role: "user" | "assistant"; content: string };
export type Engine = (system: string, messages: Message[]) => Promise<string>;

export const MAX_TOKENS = 1000; // maximum length of a reply

// Isolates the JSON of a reply (the model sometimes adds text or tags around it).
export const extractJson = (raw: string): unknown =>
  JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));

// 1. Simulation: replays pre-written replies, in order.
export const simulated = (script: string[]): Engine => {
  let i = 0;
  return async () => {
    const reply = script[i++];
    if (reply === undefined) throw new Error("simulation : plus de réponse prévue");
    return reply;
  };
};

// 2. Subscription: Claude Code in non-interactive mode (no API key).
// Isolated on purpose: --safe-mode ignores CLAUDE.md, memory, hooks, MCP servers and skills,
// --no-session-persistence keeps no session file, and the neutral working directory means
// that no project of yours is found. The model receives the system prompt and the messages, nothing else.
export const subscription: Engine = (system, messages) =>
  new Promise((resolve, reject) => {
    const args = [
      "-p", "Réponds à la conversation.", "--output-format", "json", "--system-prompt", system,
      "--tools", "", "--safe-mode", "--no-session-persistence",
    ];
    const p = spawn(process.env.CLAUDE_BIN ?? "claude", args, { windowsHide: true, cwd: tmpdir() });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("error", (e) => reject(new Error(`claude introuvable : ${e.message}`)));
    p.on("close", () => {
      let reply: { is_error?: boolean; result?: string };
      try {
        reply = JSON.parse(out);
      } catch {
        return reject(new Error("réponse illisible : " + out.slice(0, 200)));
      }
      // claude reports its own failures (for example "Not logged in") as JSON with is_error: true.
      if (reply.is_error) return reject(new Error("claude a répondu par une erreur : " + String(reply.result).slice(0, 200)));
      resolve(reply.result as string);
    });
    p.stdin.end(messages.map((m) => `[${m.role}]\n${m.content}`).join("\n\n"));
  });

// 3. Claude API: the official SDK reads the key from ANTHROPIC_API_KEY.
export const api: Engine = async (system, messages) => {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const r = await new Anthropic().messages.create({
    model: process.env.API_MODEL ?? "claude-haiku-5-5", max_tokens: MAX_TOKENS, system, messages,
  });
  return r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
};

// 4. Ollama: local model, HTTP API on port 11434.
export const ollama: Engine = async (system, messages) => {
  const res = await fetch("http://127.0.0.1:11434/api/chat", {
    method: "POST",
    signal: AbortSignal.timeout(120_000),
    body: JSON.stringify({
      model: process.env.OLLAMA_MODEL ?? "mistral", stream: false,
      messages: [{ role: "system", content: system }, ...messages],
    }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status} : est-il lancé, le modèle téléchargé ?`);
  return ((await res.json()) as { message: { content: string } }).message.content;
};

// Chosen by environment variable ENGINE; the simulation receives its script.
export function chooseEngine(script: string[] = []): Engine {
  const name = process.env.ENGINE ?? "simulated";
  if (name === "simulated") return simulated(script);
  if (name === "subscription") return subscription;
  if (name === "api") return api;
  if (name === "ollama") return ollama;
  throw new Error(`ENGINE inconnu : ${name}`);
}
