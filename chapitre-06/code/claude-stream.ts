import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { ndjson, type TokenStream } from "./stream.ts";

type StreamEvent = {
  type?: string;
  is_error?: boolean;
  result?: string;
  event?: { type?: string; delta?: { type?: string; text?: string } };
};

// Stream engine for the subscription: `claude -p` in stream-json mode, one JSON line per event.
// The signal kills the process, like fetch closes the connection for Ollama.
// As in chapter 2, a missing `claude` or an `is_error` result is an error; unlike chapter 2 (which ignores the exit code), a failing
// exit code is an error too. Never an empty "complete" stream.
// `command` is the program and its first arguments (just ["claude"]); tests put a fake program there.
export const claudeStreamFrom = (command: string[]): TokenStream => async function* (system, messages, signal) {
  const args = [
    "-p", "Réponds à la conversation.", "--output-format", "stream-json", "--include-partial-messages", "--verbose",
    "--system-prompt", system, "--tools", "", "--safe-mode", "--no-session-persistence",
  ];
  const p = spawn(command[0], [...command.slice(1), ...args], { windowsHide: true, cwd: tmpdir(), signal });
  let spawnError: Error | undefined;
  p.on("error", (e) => (spawnError = e)); // checked after the loop: the signal comes first if we asked for the stop
  p.stdin.on("error", () => {}); // a process that exits early closes the pipe: its exit code tells why
  const exitCode = new Promise<number | null>((resolve) => p.on("close", resolve));
  p.stdin.end(messages.map((m) => `[${m.role}]\n${m.content}`).join("\n\n"));
  let failure: string | undefined;
  for await (const line of ndjson(p.stdout)) {
    signal?.throwIfAborted();
    const event = line as StreamEvent;
    if (event.type === "stream_event" && event.event?.type === "content_block_delta" && event.event.delta?.type === "text_delta") {
      yield event.event.delta.text ?? "";
    }
    // claude reports its own failures (for example "Not logged in") in the final result event.
    if (event.type === "result" && event.is_error) failure = String(event.result).slice(0, 200);
  }
  const code = await exitCode;
  signal?.throwIfAborted();
  if (spawnError) throw new Error(`claude introuvable : ${spawnError.message}`);
  if (failure) throw new Error("claude a répondu par une erreur : " + failure);
  if (code !== 0) throw new Error(`claude s'est arrêté avec le code ${code}`);
};

export const claudeStream: TokenStream = (system, messages, signal) =>
  claudeStreamFrom([process.env.CLAUDE_BIN ?? "claude"])(system, messages, signal);
